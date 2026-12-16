#!/usr/bin/env node
'use strict';
// mg-styles-15 的 stdio MCP server。零依赖：只用 Node 内置模块。
// 工具清单与参数见 TOOLS。
// 包根用 __dirname 自推，不依赖 cwd（实测宿主给的 cwd 是用户主目录）。

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { PKG_ROOT, dataDir, chromePath } = require('./lib/paths.js');
const { renderStills, renderRange, renderPreview } = require('./lib/cdp-render.js');
const { reviewFrames, reviewSchema } = require('./lib/review-frames.js');
const { shotAnalysis, shotSchema } = require('./lib/shot-analysis.js');
const { measureAudio } = require('./lib/measure-audio.js');
const { ensureSamples } = require('./lib/ensure-samples.js');
const { listStyles, getStyle, listReferences, getReference } = require('./lib/skills.js');
const { verifyFilm } = require('./lib/verify-film.js');
const { cueValidate } = require('./lib/cue-validate.js');

const PROTOCOL = '2024-11-05';
const SERVER_INFO = { name: 'mg-styles-15', version: '1.0.0' };

const TOOLS = [
  {
    name: 'env_check',
    description: '检查 mg-styles-15 的本机依赖（Node / Chrome / ffmpeg / Python 音频库），并返回最终选用的数据目录。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'render_stills',
    description: '把页面在指定时间点渲成 PNG 静帧。页面必须暴露 window.DEMO / window.renderAt(t) / window.__ready。',
    inputSchema: {
      type: 'object',
      properties: {
        demoDir: { type: 'string', description: '片子目录（含 index.html）' },
        root: { type: 'string', description: '站点根；片子目录必须在它里面。默认 demoDir' },
        page: { type: 'string', description: '页面文件名，默认 index.html' },
        query: { type: 'string', description: '查询串，例如 mode=webgl' },
        times: { type: 'array', items: { type: 'number' }, description: '时间点（秒）' },
        scale: { type: 'number', description: 'deviceScaleFactor，默认 1' },
        coop: { type: 'boolean', description: 'true 时为静态服务器启用 COOP/COEP 头（供多线程 WASM / SharedArrayBuffer 使用），默认 false' },
        outDir: { type: 'string', description: '输出目录，默认 <demoDir>/out/stills' },
      },
      required: ['demoDir', 'times'],
      additionalProperties: false,
    },
  },
  {
    name: 'render_range',
    description: '把页面的一段渲成 MP4（H.264，可选 AAC）。用本机 Chrome 逐帧截图，再经 ffmpeg 合成。',
    inputSchema: {
      type: 'object',
      properties: {
        demoDir: { type: 'string', description: '片子目录（含 index.html）' },
        root: { type: 'string', description: '站点根；片子目录必须在它里面。默认 demoDir' },
        page: { type: 'string', description: '页面文件名，默认 index.html' },
        query: { type: 'string', description: '查询串，例如 mode=webgl' },
        from: { type: 'number', description: '起点秒，默认 0' },
        to: { type: 'number', description: '终点秒，默认页面时长' },
        mb: { type: 'integer', description: '运动模糊子采样数，默认 1' },
        shutter: { type: 'number', description: '快门占比，默认 0.5' },
        workers: { type: 'integer', description: '并行 Chrome 进程数，默认 1' },
        crf: { type: 'integer', description: 'x264 crf，默认 14' },
        out: { type: 'string', description: '输出 mp4，默认 <demoDir>/out/video.mp4' },
        audio: { type: 'string', description: '音轨 wav；默认找 <demoDir>/out/audio.wav' },
        noaudio: { type: 'boolean', description: 'true 则不混音轨' },
        scale: { type: 'number', description: '输出像素密度（deviceScaleFactor），默认 1' },
        supersample: { type: 'number', description: '超采样抗锯齿倍数（如 2 = 以 2× 渲染再 lanczos 缩回目标分辨率，适合 3D 细边缘与文字），默认 1' },
        bitDepth: { type: 'integer', description: '编码位深：8（默认 yuv420p，兼容最好）或 10（yuv420p10le，减少 3D 暗部与散景色带）' },
        coop: { type: 'boolean', description: 'true 时启用 COOP/COEP 头（供多线程 WASM 物理/解压库使用），默认 false' },
      },
      required: ['demoDir'],
      additionalProperties: false,
    },
  },
  {
    name: 'review_frames',
    description: '从成片、静帧或页面生成带标注的 PNG。contact_sheet 看总览，motion_strip 检查连续动作，compare_versions 比较同一时刻。返回路径后打开图片查看。',
    inputSchema: reviewSchema,
  },
  {
    name: 'shot_analysis',
    description: '按切点或指定秒区间分析亮度、色彩、运动、静止、强跳变、相邻镜头差异与快速明暗反转。compareFile 定位两版画面的区域变化。仅供复看定位。',
    inputSchema: shotSchema,
  },
  {
    name: 'render_preview',
    description: '预览源页面的 [from,to) 秒，保留原视口和时间轴，另存 MP4。默认半尺寸和原帧率，可传宽高或 scale。音轨按原时间截取。',
    inputSchema: {
      type: 'object', required: ['demoDir'], additionalProperties: false,
      properties: {
        demoDir: { type:'string', description:'含页面的片子目录' },
        root: { type:'string', description:'站点根，默认 demoDir' },
        page: { type:'string' }, query: { type:'string' }, coop: { type:'boolean' },
        from: { type:'number', minimum:0 }, to: { type:'number', exclusiveMinimum:0 },
        fps: { type:'number', exclusiveMinimum:0 },
        width: { type:'integer', minimum:2, multipleOf:2, description:'输出宽度，单边自动按比例补齐另一边' },
        height: { type:'integer', minimum:2, multipleOf:2 },
        scale: { type:'number', exclusiveMinimum:0, description:'缩放比例，不与宽高混用' },
        audio: { type:'string', description:'整片音轨，默认取 demoDir/out/audio.wav（若存在）' },
        noaudio: { type:'boolean', description:'true 强制无声' },
        out: { type:'string', description:'新的 MP4 路径，默认 demoDir/out/preview.mp4，拒绝已存在的文件与 video.mp4' },
      },
    },
  },
  {
    name: 'measure_audio',
    description: '解码成片测综合响度、真峰值、LRA 与音画起始偏移。detailed 增加分声道峰值、相关性、单声道折叠、静音区间、频段能量、频谱重心与突发峰值。',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: '成片或音频文件路径' }, detailed: { type:'boolean', default:false } },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'ensure_samples',
    description: '检查（并可选下载）mgaudio 缺的 CC0 VCSL 采样到数据目录。默认只列出缺什么，不下载。',
    inputSchema: {
      type: 'object',
      properties: {
        fetch: { type: 'boolean', description: 'true 才下载并构建（完整选集约 175 MB）；默认 false 只列清单' },
        keys: { type: 'string', description: '逗号分隔的乐器名，只处理这些' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'list_styles',
    description: '列出 18 种可选风格的 slug、原理简介与体积。可以跨风格组合，也可直接从题材出发。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_style',
    description: '按需取风格。构思时显式传 section=principles，解决制作问题用 techniques，主动要案例才取 examples。full 或省略 section 兼容旧版全文。',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'list_styles 返回的 slug，例如 style-01-flat-vector' },
        section: { type:'string', enum:['principles','techniques','examples','full'], default:'full' },
      },
      required: ['slug'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_reference',
    description: '按问题取一份导演摄影、3D、声音或制作与验收参考。省略 name 列出全部共享文档。',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', description: 'shared/ 下的相对路径，可省略 .md；省略则返回清单' } },
      additionalProperties: false,
    },
  },
  {
    name: 'verify_film',
    description: '自动验收成片：只核硬约束（容器/编码、规格、帧数、响度、真峰值、cue 表声明的切点处画面确有跳变、同一帧可复现），不核创意。创意相关的量只报数字；判不了的列在 needsHuman。规格由调用方传，本工具不写死时长与分辨率。',
    inputSchema: {
      type: 'object',
      properties: {
        file: { type: 'string', description: '成片路径' },
        expect: {
          type: 'object',
          description: '这支片子声明的规格，宽高可独立指定',
          additionalProperties: false,
          properties: {
            width: { type: 'integer' }, height: { type: 'integer' }, fps: { type: 'number' },
            duration: { type: 'number' }, frames: { type: 'integer' },
            pixFmt: { type: 'string', description: '期望像素格式，默认 yuv420p（10-bit 填 yuv420p10le，填 any 则不限）' },
            audio: { type: 'boolean', description: 'false = 这支片子没有音轨' },
            loudness: { type: 'number', description: '目标综合响度 LUFS；省略则不核' },
            loudnessTolerance: { type: 'number', description: '默认 1 LU' },
            truePeakMax: { type: 'number', description: '默认 −1 dBTP' },
          },
        },
        cueFile: { type: 'string', description: 'cues.json；给了就核「声明的切点处画面确有跳变」' },
        demoDir: { type: 'string', description: '给了就在多个时刻分别渲两次核确定性（默认允许 GPU ±1 灰阶舍入，传 determinismMaxDiff=0 则要求逐字节一致）' },
        root: { type: 'string', description: '确定性检查时的站点根（与 demoDir 配套；省略则取 demoDir 上级目录）' },
        page: { type: 'string' },
        query: { type: 'string' },
        scale: { type: 'number' },
        coop: { type: 'boolean' },
        determinismMaxDiff: { type: 'integer', description: '确定性允许的最大 RGB 单通道差，默认 1（0 = 逐字节一致）' },
        times: { type: 'array', items: { type: 'number' }, description: '确定性检查的时间点，默认取首尾和代表镜头，少镜头时补四分点' },
      },
      required: ['file'],
      additionalProperties: false,
    },
  },
  {
    name: 'cue_validate',
    description: '核 cue 表自洽（能解析、frame 是整数且在范围内、给了 t 就与 frame 对得上、id 唯一、切点递增），可选核与画面/音频是否对得上。不核创意：切点离拍点多远只报数字。',
    inputSchema: {
      type: 'object',
      properties: {
        cueFile: { type: 'string' },
        fps: { type: 'number' },
        frames: { type: 'integer', description: '总帧数；不给就用 duration × fps' },
        duration: { type: 'number' },
        videoFile: { type: 'string', description: '给了就核「声明的切点处画面确有跳变」，并列出没声明的强跳变（只报不判）' },
        audioFile: { type: 'string', description: '给了就报每个切点离最近音频 onset 多少毫秒' },
      },
      required: ['cueFile', 'fps'],
      additionalProperties: false,
    },
  },
];

function run(cmd, args) {
  try {
    const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 20000 });
    if (r.error) return { ok: false, error: String(r.error.message || r.error) };
    if (r.status !== 0) {
      const first = (r.stderr || '').trim().split('\n')[0];
      return { ok: false, error: first || 'exit ' + r.status };
    }
    return { ok: true, out: (r.stdout || '').trim() };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

// 配乐工具包（mgaudio）一共要 8 个库，清单见 skills/code-to-video/scripts/requirements.txt。
// 前 4 个在 import mgaudio 时就要；后 4 个是函数里的懒加载——缺了 import 不报错，
// 要到出片（m.export → 母带）、效果器或频谱图那一刻才抛 ModuleNotFoundError。
// 所以预检必须查全 8 个：只查前 4 个会报 ok，然后在最后一步失败。
const AUDIO_LIBS = ['numpy', 'scipy', 'soundfile', 'numba', 'pedalboard', 'pyloudnorm', 'matplotlib', 'librosa'];
const AUDIO_LIBS_EAGER = ['numpy', 'scipy', 'soundfile', 'numba'];

// skill 要求 Python 3.11+；只查库能不能 import 会漏报版本过低。
function pythonReport(py) {
  const fallback = '可直接使用已有授权音轨或 FFmpeg 合成。页面渲染、声音测量及验收不依赖 Python。';
  if (!py.ok) return { error: py.error, audioToolkitReady: false, note: fallback };
  const parts = py.out.split('|');
  const ver = parts[0] || '';
  const libs = parts[1] || '';
  const nums = ver.split('.').map((x) => parseInt(x, 10));
  const tooOld = !(nums[0] > 3 || (nums[0] === 3 && nums[1] >= 11));
  const missing = libs.indexOf('missing:') === 0
    ? libs.slice('missing:'.length).split(',').filter(Boolean) : [];
  const notes = [];
  if (tooOld) notes.push('可选配乐工具包需要 Python 3.11+，当前 ' + ver);
  if (missing.length) {
    const eager = missing.filter((m) => AUDIO_LIBS_EAGER.indexOf(m) >= 0);
    const lazy = missing.filter((m) => AUDIO_LIBS_EAGER.indexOf(m) < 0);
    notes.push('配乐工具包缺 ' + missing.join('、') + '。'
      + (eager.length ? '缺 ' + eager.join('、') + ' 时 import mgaudio 就会失败。' : '')
      + (lazy.length ? '缺 ' + lazy.join('、') + ' 时 import 不报错，但出片（m.export / 母带）、效果器或频谱图会抛 ModuleNotFoundError。' : '')
      + '清单见 <packageRoot>/skills/code-to-video/scripts/requirements.txt；本 MCP 不装任何 Python 包。');
  }
  return {
    python3: 'found',
    version: ver,
    audioLibs: libs,
    audioLibsChecked: AUDIO_LIBS,
    audioMissing: missing,
    meetsRequirement: !tooOld,
    audioToolkitReady: !tooOld && !missing.length,
    note: notes.length ? notes.concat(fallback).join(' ') : null,
  };
}

// 入口 skill 按根目录 plugin.json 的 name 找 skills/<name>/SKILL.md——改名不需要改这里。
function declaredSkills() {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'plugin.json'), 'utf8'));
    const name = typeof m.name === 'string' ? m.name : '';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) return [];
    const p = `skills/${name}/SKILL.md`;
    return [{ path: p, present: fs.existsSync(path.join(PKG_ROOT, p)) }];
  } catch (e) {
    return [];
  }
}

function envCheck() {
  const dir = dataDir();
  let dirState = 'exists';
  if (!fs.existsSync(dir)) {
    try { fs.mkdirSync(dir, { recursive: true }); dirState = 'created'; }
    catch (e) { dirState = 'unwritable: ' + (e.message || e); }
  }
  const ff = run('ffmpeg', ['-version']);
  const fp = run('ffprobe', ['-version']);
  const py = run('python3', ['-c',
    'import sys, importlib.util as u;mods=' + JSON.stringify(AUDIO_LIBS) + ';'
    + 'missing=[m for m in mods if u.find_spec(m) is None];'
    + 'print(sys.version.split()[0] + "|" + ("missing:" + ",".join(missing) if missing else "ok"))']);
  const declared = declaredSkills();
  return {
    version: SERVER_INFO.version,
    toolCount: TOOLS.length,
    node: process.version,
    platform: process.platform,
    packageRoot: PKG_ROOT,
    cwd: process.cwd(),
    skillPresent: declared.length > 0 && declared.every((s) => s.present),
    declaredSkills: declared,
    stylesDir: path.join(PKG_ROOT, 'skills'),
    sharedDir: path.join(PKG_ROOT, 'shared'),
    styleCount: listStyles().length,
    referenceCount: listReferences().length,
    dataDir: dir,
    dataDirState: dirState,
    chrome: { path: chromePath(), envOverride: process.env.MG_CHROME || null },
    ffmpeg: ff.ok ? ff.out.split('\n')[0] : { error: ff.error },
    ffprobe: fp.ok ? fp.out.split('\n')[0] : { error: fp.error },
    python: pythonReport(py),
  };
}

function need(params, key) {
  const v = params[key];
  if (typeof v !== 'string' || !v) throw new Error('缺参数 ' + key + '（字符串）');
  return v;
}

async function callTool(name, params) {
  if (name === 'env_check') return envCheck();
  if (name === 'render_stills') {
    const times = params.times;
    if (!Array.isArray(times) || !times.length) throw new Error('缺参数 times（非空数组）');
    return renderStills(Object.assign({}, params, { times: times.map(Number) }));
  }
  if (name === 'render_range') {
    if (typeof params.demoDir !== 'string' || !params.demoDir) throw new Error('缺参数 demoDir（字符串）');
    return renderRange(params);
  }
  if (name === 'review_frames') return reviewFrames(params);
  if (name === 'shot_analysis') return shotAnalysis(params);
  if (name === 'render_preview') return renderPreview(params);
  if (name === 'measure_audio') return measureAudio(need(params, 'path'), undefined, params.detailed);
  if (name === 'ensure_samples') return ensureSamples(params);
  if (name === 'list_styles') return { styles: listStyles() };
  if (name === 'get_style') return getStyle(need(params, 'slug'), params.section);
  if (name === 'get_reference') return params.name ? getReference(need(params, 'name')) : { references: listReferences() };
  if (name === 'verify_film') {
    const fields = TOOLS.find(t=>t.name===name).inputSchema.properties.expect.properties;
    for (const key of Object.keys(params.expect || {})) {
      if (!Object.hasOwn(fields,key)) throw new Error('未支持的验收规格 expect.' + key);
    }
    return verifyFilm(params);
  }
  if (name === 'cue_validate') return cueValidate(params);
  throw new Error('unknown tool: ' + String(name));
}

function send(obj) { process.stdout.write(JSON.stringify(obj) + '\n'); }

function ok(id, value) {
  send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] } });
}

function fail(id, message) {
  send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(message) }], isError: true } });
}

async function handle(msg) {
  const id = msg.id;
  const method = msg.method;
  const params = msg.params || {};
  if (method === 'initialize') {
    send({ jsonrpc: '2.0', id, result: {
      protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : PROTOCOL,
      capabilities: { tools: {} },
      serverInfo: SERVER_INFO,
    } });
    return;
  }
  if (method === 'notifications/initialized' || method === 'initialized') return;
  if (method === 'ping') { send({ jsonrpc: '2.0', id, result: {} }); return; }
  if (method === 'tools/list') { send({ jsonrpc: '2.0', id, result: { tools: TOOLS } }); return; }
  if (method === 'tools/call') {
    try { ok(id, await callTool(params.name, params.arguments || {})); }
    catch (e) { fail(id, (e && e.message) || e); }
    return;
  }
  if (id !== undefined && id !== null) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'method not found: ' + String(method) } });
  }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch (e) { continue; }
    handle(msg).catch((e) => {
      if (msg && msg.id !== undefined && msg.id !== null) fail(msg.id, (e && e.message) || e);
    });
  }
});
process.stdin.on('end', () => process.exit(0));
