'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const names = ['env_check', 'list_styles', 'get_style', 'get_reference', 'ensure_samples',
  'render_stills', 'render_range', 'measure_audio', 'cue_validate', 'verify_film',
  'render_preview', 'review_frames', 'shot_analysis'];
const refs = ['cinematography', 'camera-motion', 'lighting', 'art-direction', 'storytelling',
  'editing-rhythm', '3d-modeling', '3d-materials', '3d-surface-detail', '3d-studio-lighting',
  '3d-physics', '3d-rendering', 'music-composition', 'foley-design', 'spatial-audio', 'mixing'];

test('stdio 能发现 13 个工具，逐份获取分层风格和参考，旧请求仍返回全文', {timeout: 60000}, async t => {
  const child = spawn(process.execPath, [path.join(root, 'server.js')], { cwd: __dirname, stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => { child.stdin.end(); child.kill(); });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  async function request(method, params = {}) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    const line = await lines.next();
    assert.ok(!line.done, '服务提前退出');
    const reply = JSON.parse(line.value);
    assert.equal(reply.id, id);
    assert.equal(reply.jsonrpc, '2.0');
    assert.equal(reply.error, undefined);
    return reply.result;
  }
  async function call(name, args = {}) {
    const r = await request('tools/call', { name, arguments: args });
    const text = r.content[0].text;
    if (r.isError) throw new Error(text);
    return JSON.parse(text);
  }
  const hello = await request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.deepEqual(hello.serverInfo, { name: 'mg-styles-15', version: '1.0.0' });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const { tools } = await request('tools/list');
  assert.deepEqual(tools.map(t => t.name).sort(), [...names].sort());
  for (const {inputSchema: schema} of tools) {
    assert.equal(schema.type, 'object');
    assert.equal(schema.additionalProperties, false);
    for (const key of schema.required || []) assert.ok(Object.hasOwn(schema.properties, key));
  }
  const env = await call('env_check');
  assert.deepEqual([env.version, env.packageRoot, env.toolCount, env.styleCount, env.referenceCount], ['1.0.0', root, 13, 18, 37]);
  assert.deepEqual(env.declaredSkills, [{ path: 'skills/code-to-video/SKILL.md', present: true }]);
  if (!env.python.audioToolkitReady) assert.match(env.python.note, /FFmpeg/);
  const { styles } = await call('list_styles');
  assert.equal(new Set(styles.map(s => s.slug)).size, 18);
  for (const { slug } of styles) {
    const old = await call('get_style', { slug });
    for (const section of ['principles', 'techniques', 'examples', 'full']) {
      const r = await call('get_style', { slug, section });
      assert.equal(r.section, section);
      assert.equal(r.slug, slug);
      if (section === 'full') assert.deepEqual(r, old);
      else assert.notEqual(r.content, old.content);
    }
  }
  const { references } = await call('get_reference');
  const listed = new Set(references.map(r => r.name));
  assert.equal(listed.size, 37);
  for (const name of refs) assert.ok(listed.has(name), name);
  for (const name of listed) {
    const r = await call('get_reference', { name });
    assert.equal(r.content, fs.readFileSync(path.join(root, 'shared', name + '.md'), 'utf8'));
    assert.ok(r.content.trim());
  }
  await assert.rejects(call('get_reference', { name: '../README' }), /非法/);
  await assert.rejects(call('get_style', { slug: styles[0].slug, section: 'bad' }), /未知风格分层/);
  await assert.rejects(call('verify_film', { file: 'missing', expect: { widht: 100 } }), /expect.widht/);
});
