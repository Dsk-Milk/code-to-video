'use strict';
// 按需取风格 skill 与共享制作标准。只读包内文件，不写任何东西。
// 风格 skill 放在 skills/style-*/SKILL.md；共享标准放在 shared/。

const fs = require('node:fs');
const path = require('node:path');
const { PKG_ROOT, SKILLS_DIR, SHARED_DIR } = require('./paths.js');

const STYLE_PREFIX = 'style-';
const SEG_RE = /^[A-Za-z0-9._-]+$/;

function parseFrontmatter(txt) {
  if (!txt.startsWith('---')) return { name: null, description: null, body: txt };
  const end = txt.indexOf('\n---', 3);
  if (end < 0) return { name: null, description: null, body: txt };
  const fm = txt.slice(3, end);
  const nm = /^name:[ \t]*(.*)$/m.exec(fm);
  const dm = /^description:[ \t]*(.*)$/m.exec(fm);
  return {
    name: nm ? nm[1].trim() : null,
    description: dm ? dm[1].trim() : null,
    body: txt.slice(end + 4).replace(/^\n+/, ''),
  };
}

// 只允许落在 base 之内的路径：段名限制字符集，并拒绝以点开头的段（挡住 .. 与隐藏文件）。
function safeJoin(base, rel) {
  if (typeof rel !== 'string' || !rel) throw new Error('缺路径参数');
  for (const s of rel.split('/')) {
    if (!s || s.startsWith('.') || !SEG_RE.test(s)) throw new Error('路径段非法：' + s);
  }
  const full = path.resolve(base, rel);
  if (full !== base && !full.startsWith(base + path.sep)) throw new Error('路径越界：' + rel);
  return full;
}

function listStyles() {
  if (!fs.existsSync(SKILLS_DIR)) return [];
  const out = [];
  for (const dir of fs.readdirSync(SKILLS_DIR, { withFileTypes: true })) {
    if (!dir.isDirectory() || !dir.name.startsWith(STYLE_PREFIX)) continue;
    const file = path.join(SKILLS_DIR, dir.name, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    const txt = fs.readFileSync(file, 'utf8');
    const fm = parseFrontmatter(txt);
    out.push({
      slug: dir.name,
      name: fm.name || dir.name,
      description: fm.description || null,
      bytes: Buffer.byteLength(txt, 'utf8'),
      path: path.relative(PKG_ROOT, file),
    });
  }
  out.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  return out;
}

const styleSections = { principles: 'SKILL.md', techniques: 'techniques.md', examples: 'examples.md', full: 'full.md' };

function getStyle(slug, section = 'full') {
  if (typeof slug !== 'string' || !slug.startsWith(STYLE_PREFIX)) {
    throw new Error('slug 必须以 style- 开头（用 list_styles 看清单）');
  }
  if (typeof section !== 'string' || !Object.hasOwn(styleSections, section)) throw new Error('未知风格分层：' + section);
  const file = safeJoin(SKILLS_DIR, slug + '/' + styleSections[section]);
  if (!fs.existsSync(file)) throw new Error('没有这个风格：' + slug + '（用 list_styles 看清单）');
  const txt = fs.readFileSync(file, 'utf8');
  const fm = parseFrontmatter(txt);
  const header = fm.name ? fm : parseFrontmatter(fs.readFileSync(path.join(path.dirname(file), 'SKILL.md'), 'utf8'));
  return {
    slug, section,
    name: header.name,
    description: header.description,
    path: path.relative(PKG_ROOT, file),
    bytes: Buffer.byteLength(txt, 'utf8'),
    content: fm.body,
  };
}

function listReferences() {
  if (!fs.existsSync(SHARED_DIR)) return [];
  const out = [];
  const walk = (dir, prefix) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? prefix + '/' + e.name : e.name;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, rel);
      else if (e.isFile() && e.name.endsWith('.md')) {
        out.push({ name: rel.replace(/\.md$/, ''), path: path.relative(PKG_ROOT, full), bytes: fs.statSync(full).size });
      }
    }
  };
  walk(SHARED_DIR, '');
  out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return out;
}

function getReference(name) {
  const rel = name.endsWith('.md') ? name : name + '.md';
  const file = safeJoin(SHARED_DIR, rel);
  if (!fs.existsSync(file)) throw new Error('没有这份标准：' + name + '（不给 name 时返回清单）');
  const txt = fs.readFileSync(file, 'utf8');
  return {
    name: rel.replace(/\.md$/, ''),
    path: path.relative(PKG_ROOT, file),
    bytes: Buffer.byteLength(txt, 'utf8'),
    content: txt,
  };
}

module.exports = { listStyles, getStyle, listReferences, getReference };
