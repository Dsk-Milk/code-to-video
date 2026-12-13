'use strict';
const fs = require('node:fs');

// null 表示所需证据不足。只有明确跳过的可选项才不影响 ok。
function checks() {
  const hard = [], unchecked = [], facts = {};
  function push(id, ok, measured, expected, note = '') {
    const row = { id, ok: ok === true, status: ok == null ? 'unchecked' : ok ? 'pass' : 'fail', measured, expected, note };
    hard.push(row);
    if (ok == null) unchecked.push({ id, required: true, note: note || String(measured) });
  }
  function skip(id, note) { unchecked.push({ id, required: false, note }); }
  function result(needsHuman, boundary) {
    return { ok: hard.length > 0 && hard.every(h => h.ok), hard, unchecked, facts, needsHuman, boundary };
  }
  return { push, skip, facts, result };
}

function checkCues(file, fps, frames, push) {
  let json;
  try { json = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { push('parse', false, e.message, '可读取的 JSON'); return null; }
  const list = Array.isArray(json) ? json : json?.cues;
  if (!Array.isArray(list)) { push('parse', false, '读不到数组', 'JSON 数组或 {cues:[...]}'); return null; }
  const shape = Array.isArray(json) ? 'array' : 'object.cues';
  push('parse', true, shape, 'JSON 数组或 {cues:[...]}');
  if (json.fps != null) push('fps', Number.isFinite(json.fps) && Math.abs(json.fps - fps) < 1e-6, json.fps, fps);
  const byType = Object.create(null), ids = new Set();
  const bad = [], out = [], mismatch = [], dup = [], cuts = [];
  list.forEach((c, i) => {
    if (!c || !Number.isInteger(c.frame)) { bad.push(i); return; }
    const type = c.type || 'cue';
    byType[type] = (byType[type] || 0) + 1;
    if (c.frame < 0 || c.frame >= frames) out.push(c.frame);
    for (const t of [c.t, c.time]) {
      if (t != null && (!Number.isFinite(t) || Math.abs(t * fps - c.frame) > 0.5)) mismatch.push({ frame: c.frame, t });
    }
    if (c.id != null) { if (ids.has(c.id)) dup.push(c.id); ids.add(c.id); }
    if (type === 'cut' || type === 'hard_cut') cuts.push(c.frame);
  });
  push('frame.integer', !bad.length, bad.length ? { indices: bad } : list.length, '每条都有整数 frame');
  push('frame.inRange', !out.length, out.length ? out : list.length, '[0,' + frames + ')');
  push('time.frame.agree', !mismatch.length, mismatch, '|t × fps − frame| ≤ 0.5');
  push('id.unique', !dup.length, dup, '给了 id 的条目必须唯一');
  push('cut.increasing', cuts.every((f,i) => i === 0 || f > cuts[i-1]), cuts, '切点帧号严格递增');
  return { shape, count: list.length, byType, declaredCuts: cuts };
}

function checkCutPicture(pic, cuts, push, facts, id) {
  const evidence = cuts.map(pic.cutEvidence);
  const missing = evidence.filter(x => x.status === 'fail');
  const uncertain = evidence.filter(x => x.status === 'unchecked');
  facts.cutEvidence = evidence;
  facts.strongJumpsNotDeclared = pic.cuts.filter(c => !cuts.some(f => Math.abs(f - c) <= 1));
  push(id, missing.length ? false : uncertain.length ? null : true,
    missing.length || uncertain.length ? { missing, uncertain } : cuts.length,
    '声明的硬切处存在跳变', '32×18 局部帧差与两侧较静的一侧比较。证据不足时需查看连续帧。');
}
module.exports = { checks, checkCues, checkCutPicture };
