'use strict';
// review_frames：把成片（MP4）或已有静帧拼成一张 review 拼图，让人一眼看完一支片子的走向。
//
// 三种模式（mode）：
//   contact_sheet    均匀（或指定 times / cue 切点中点）抽帧铺成网格；默认模式
//   motion_strip     以 frame（0 起）为中心取 count 个连续帧，看运动是否顺、有没有抖/跳
//   compare_versions 两个版本在同一时间点并排，看改了什么
//
// 为什么自己画字：drawtext 依赖 ffmpeg 的 libfreetype 与系统字体，换台机器就可能没有；
// 这里用内置 5×7 点阵把帧号/时间码/版本标记直接写进像素，只用 Node 内置 zlib 编 PNG。
//
// 画面一律 scale=...:force_original_aspect_ratio=decrease + pad：
// 宁可留底边，不拉伸。抽帧走 ffmpeg 的 rawvideo stdout，不落中间帧文件。

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { renderStills } = require('./cdp-render.js');

const MODES = ['contact_sheet', 'motion_strip', 'compare_versions'];

// 上限：拼图是给人看的，超过这些数字既看不清也吃内存。
const LIMITS = {
  maxTiles: 48,
  maxTimes: 48,
  maxImages: 48,
  minTileWidth: 48,
  maxTileWidth: 1920,
  maxColumns: 12,
  maxCount: 48,
  maxSide: 20000,
  maxPixels: 60e6,
  maxVideoBytes: 8 * 1024 * 1024 * 1024,
  maxImageBytes: 256 * 1024 * 1024,
};

const COLORS = {
  bg: [16, 16, 20],
  border: [44, 46, 56],
  label: [24, 26, 34],
  labelCompare: [36, 27, 24],
  text: [236, 240, 246],
  version: [120, 190, 255],
  versionCompare: [255, 186, 120],
};
const PAD_HEX = '0x101014'; // 与 COLORS.bg 一致，留边看不出来

// ---------------------------------------------------------------- 5×7 点阵字
// 只收大写、数字与常用标点：时间码与帧号用不到小写，转大写后一样读得懂。
const FONT_ROWS = {
  ' ': '00000/00000/00000/00000/00000/00000/00000',
  '0': '01110/10001/10011/10101/11001/10001/01110',
  '1': '00100/01100/00100/00100/00100/00100/01110',
  '2': '01110/10001/00001/00010/00100/01000/11111',
  '3': '11110/00001/00001/01110/00001/00001/11110',
  '4': '00010/00110/01010/10010/11111/00010/00010',
  '5': '11111/10000/11110/00001/00001/10001/01110',
  '6': '00110/01000/10000/11110/10001/10001/01110',
  '7': '11111/00001/00010/00100/01000/01000/01000',
  '8': '01110/10001/10001/01110/10001/10001/01110',
  '9': '01110/10001/10001/01111/00001/00010/01100',
  A: '01110/10001/10001/11111/10001/10001/10001',
  B: '11110/10001/10001/11110/10001/10001/11110',
  C: '01110/10001/10000/10000/10000/10001/01110',
  D: '11100/10010/10001/10001/10001/10010/11100',
  E: '11111/10000/10000/11110/10000/10000/11111',
  F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01110/10001/10000/10111/10001/10001/01111',
  H: '10001/10001/10001/11111/10001/10001/10001',
  I: '01110/00100/00100/00100/00100/00100/01110',
  J: '00111/00010/00010/00010/00010/10010/01100',
  K: '10001/10010/10100/11000/10100/10010/10001',
  L: '10000/10000/10000/10000/10000/10000/11111',
  M: '10001/11011/10101/10101/10001/10001/10001',
  N: '10001/11001/10101/10011/10001/10001/10001',
  O: '01110/10001/10001/10001/10001/10001/01110',
  P: '11110/10001/10001/11110/10000/10000/10000',
  Q: '01110/10001/10001/10001/10101/10010/01101',
  R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110',
  T: '11111/00100/00100/00100/00100/00100/00100',
  U: '10001/10001/10001/10001/10001/10001/01110',
  V: '10001/10001/10001/10001/10001/01010/00100',
  W: '10001/10001/10001/10101/10101/11011/10001',
  X: '10001/10001/01010/00100/01010/10001/10001',
  Y: '10001/10001/01010/00100/00100/00100/00100',
  Z: '11111/00001/00010/00100/01000/10000/11111',
  '.': '00000/00000/00000/00000/00000/00110/00110',
  ':': '00000/00110/00110/00000/00110/00110/00000',
  '-': '00000/00000/00000/11111/00000/00000/00000',
  '_': '00000/00000/00000/00000/00000/00000/11111',
  '/': '00001/00010/00010/00100/01000/01000/10000',
  '+': '00000/00100/00100/11111/00100/00100/00000',
  '=': '00000/00000/11111/00000/11111/00000/00000',
  '#': '01010/01010/11111/01010/11111/01010/01010',
  '(': '00010/00100/01000/01000/01000/00100/00010',
  ')': '01000/00100/00010/00010/00010/00100/01000',
  '%': '11001/11010/00010/00100/01000/01011/10011',
  '?': '01110/10001/00010/00100/00100/00000/00100',
};
const GLYPHS = {};
for (const k of Object.keys(FONT_ROWS)) GLYPHS[k] = FONT_ROWS[k].split('/');
const GLYPH_W = 5;
const GLYPH_H = 7;
const ADVANCE = GLYPH_W + 1;

function textWidth(text, scale) {
  if (!text) return 0;
  return (text.length * ADVANCE - 1) * scale;
}

// ---------------------------------------------------------------- 画布与 PNG
function fillRect(buf, W, H, x, y, w, h, color) {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w);
  const y1 = Math.min(H, y + h);
  if (x1 <= x0 || y1 <= y0) return;
  for (let yy = y0; yy < y1; yy++) {
    const rowBase = yy * W * 3;
    for (let xx = x0; xx < x1; xx++) {
      const o = rowBase + xx * 3;
      buf[o] = color[0];
      buf[o + 1] = color[1];
      buf[o + 2] = color[2];
    }
  }
}

function drawText(buf, W, H, x, y, text, scale, color) {
  const t = String(text == null ? '' : text).toUpperCase();
  for (let i = 0; i < t.length; i++) {
    const g = GLYPHS[t[i]] || GLYPHS['?'];
    for (let gy = 0; gy < GLYPH_H; gy++) {
      const row = g[gy];
      for (let gx = 0; gx < GLYPH_W; gx++) {
        if (row[gx] !== '1') continue;
        fillRect(buf, W, H, x + (i * ADVANCE + gx) * scale, y + gy * scale, scale, scale, color);
      }
    }
  }
}

function blit(dst, dw, dh, src, sw, sh, ox, oy) {
  for (let y = 0; y < sh; y++) {
    const dy = oy + y;
    if (dy < 0 || dy >= dh) continue;
    src.copy(dst, (dy * dw + ox) * 3, y * sw * 3, y * sw * 3 + sw * 3);
  }
}

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  typeBuf.copy(out, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 8 + data.length);
  return out;
}

function encodePng(W, H, rgb) {
  const stride = W * 3;
  const raw = Buffer.alloc((stride + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (stride + 1)] = 0; // 过滤器 0（None）：每行原样
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 2;  // color type: truecolor RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- 参数校验
function fail(msg) {
  throw new Error(msg);
}

function firstLine(text) {
  const s = String(text == null ? '' : text).trim();
  return s ? s.split('\n')[0] : '';
}

function readNumber(v, name, opts = {}) {
  if (v === undefined || v === null) {
    if (opts.def !== undefined) return opts.def;
    fail('缺参数 ' + name);
  }
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) fail(name + ' 必须是数字，收到：' + JSON.stringify(v));
  if (opts.int && !Number.isInteger(n)) fail(name + ' 必须是整数，收到：' + n);
  if (opts.min !== undefined && n < opts.min) fail(name + ' 不能小于 ' + opts.min + '，收到：' + n);
  if (opts.max !== undefined && n > opts.max) fail(name + ' 不能大于 ' + opts.max + '，收到：' + n);
  return n;
}

function readString(v, name, opts = {}) {
  if (v === undefined || v === null || v === '') {
    if (opts.def !== undefined) return opts.def;
    fail('缺参数 ' + name + '（字符串）');
  }
  if (typeof v !== 'string') fail(name + ' 必须是字符串，收到：' + JSON.stringify(v));
  if (!v.trim()) fail(name + ' 不能是空字符串');
  return opts.asPath ? path.resolve(v) : v;
}

function readStringArray(v, name, max) {
  if (!Array.isArray(v) || v.length === 0) fail(name + ' 必须是非空字符串数组');
  if (v.length > max) fail(name + ' 最多 ' + max + ' 项，收到 ' + v.length);
  return v.map((item, i) => {
    if (typeof item !== 'string' || !item.trim()) fail(name + '[' + i + '] 必须是路径字符串');
    return path.resolve(item);
  });
}

function readNumberArray(v, name, max) {
  if (!Array.isArray(v) || v.length === 0) fail(name + ' 必须是非空数字数组');
  if (v.length > max) fail(name + ' 最多 ' + max + ' 项，收到 ' + v.length);
  return v.map((item, i) => {
    const n = typeof item === 'number' ? item : Number(item);
    if (!Number.isFinite(n)) fail(name + '[' + i + '] 必须是数字，收到：' + JSON.stringify(item));
    if (n < 0) fail(name + '[' + i + '] 不能是负数，收到：' + n);
    return n;
  });
}

function samePath(a, b) {
  try {
    const src = fs.statSync(a, { bigint: true });
    const dst = fs.statSync(b, { bigint: true });
    return src.dev === dst.dev && src.ino === dst.ino;
  } catch (e) {
    return path.resolve(a) === path.resolve(b);
  }
}

function checkInputFile(p, name, maxBytes) {
  let st;
  try {
    st = fs.statSync(p);
  } catch (e) {
    fail(name + ' 不存在或读不到：' + p);
  }
  if (!st.isFile()) fail(name + ' 不是文件：' + p);
  if (st.size <= 0) fail(name + ' 是空文件：' + p);
  if (maxBytes && st.size > maxBytes) {
    fail(name + ' 太大（' + Math.round(st.size / 1048576) + ' MB），上限 ' + Math.round(maxBytes / 1048576) + ' MB');
  }
  return st;
}

// ---------------------------------------------------------------- ffmpeg 侧
function parseRate(s) {
  if (typeof s !== 'string') return null;
  if (s.indexOf('/') < 0) {
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  const parts = s.split('/').map(Number);
  if (!parts[1]) return null;
  const r = parts[0] / parts[1];
  return Number.isFinite(r) && r > 0 ? r : null;
}

// 静帧没有时长，所以时长检查放在 probe 里，不在 probeStream 里。
function probeStream(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries',
    'format=duration:stream=index,codec_type,codec_name,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_frames,duration',
    '-of', 'json', file], { encoding: 'buffer', maxBuffer: 1 << 26 });
  if (r.error) fail('跑不了 ffprobe：' + String(r.error.message || r.error));
  if (r.status !== 0) fail('ffprobe 读不了 ' + path.basename(file) + '：' + firstLine(r.stderr));
  let j;
  try {
    j = JSON.parse(String(r.stdout));
  } catch (e) {
    fail('ffprobe 输出不是 JSON：' + path.basename(file));
  }
  const v = (j.streams || []).find((s) => s.codec_type === 'video');
  if (!v) fail('没有视频流：' + path.basename(file));
  const fps = parseRate(v.avg_frame_rate) || parseRate(v.r_frame_rate);
  const fmtDur = j.format && j.format.duration != null ? Number(j.format.duration) : null;
  const stDur = v.duration != null ? Number(v.duration) : null;
  const duration = fmtDur && fmtDur > 0 ? fmtDur : (stDur && stDur > 0 ? stDur : null);
  let frames = v.nb_frames != null ? Number(v.nb_frames) : null;
  if ((!frames || !Number.isFinite(frames) || frames <= 0) && duration && fps) {
    frames = Math.max(1, Math.round(duration * fps));
  }
  return {
    width: v.width,
    height: v.height,
    fps: fps || null,
    duration: duration && Number.isFinite(duration) ? duration : null,
    frames: frames && Number.isFinite(frames) ? frames : null,
    codec: v.codec_name,
    pixFmt: v.pix_fmt || null,
  };
}

function probe(file) {
  const p = probeStream(file);
  if (!p.duration) fail('读不出时长（不是带时长的视频？）：' + path.basename(file));
  if (!p.frames) p.frames = Math.max(1, Math.round(p.duration * (p.fps || 30)));
  return p;
}

function fitFilter(w, h) {
  return 'scale=' + w + ':' + h + ':force_original_aspect_ratio=decrease:flags=lanczos,'
    + 'pad=' + w + ':' + h + ':(ow-iw)/2:(oh-ih)/2:color=' + PAD_HEX + ',setsar=1,format=rgb24';
}

// 取某一时刻的一帧，直接拿 RGB24 原始像素；不落文件。
function grab(file, timeSec, w, h) {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin',
    '-ss', Number(timeSec).toFixed(6), '-i', file,
    '-frames:v', '1', '-an', '-sn', '-vf', fitFilter(w, h),
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'];
  const r = spawnSync('ffmpeg', args, { encoding: 'buffer', maxBuffer: 1 << 30 });
  if (r.error) fail('跑不了 ffmpeg：' + String(r.error.message || r.error));
  if (r.status !== 0) {
    fail('抽帧失败（' + path.basename(file) + ' @' + Number(timeSec).toFixed(3) + 's）：' + firstLine(r.stderr));
  }
  const need = w * h * 3;
  if (!r.stdout || r.stdout.length < need) {
    fail('抽帧不足一帧（' + path.basename(file) + ' @' + Number(timeSec).toFixed(3) + 's）：'
      + (r.stdout ? r.stdout.length : 0) + ' 字节，需要 ' + need);
  }
  return r.stdout.subarray(0, need);
}

// ---------------------------------------------------------------- 时间规划
function readCuts(cueFile, frames) {
  let j;
  try {
    j = JSON.parse(fs.readFileSync(cueFile, 'utf8'));
  } catch (e) {
    fail('cue 表读不了或不是 JSON：' + cueFile);
  }
  const list = Array.isArray(j) ? j : (j && Array.isArray(j.cues) ? j.cues : null);
  if (!list) fail('cue 表要是 JSON 数组或 {cues:[...]}：' + cueFile);
  const cuts = [];
  let skipped = 0;
  list.forEach((c) => {
    if (!c || typeof c !== 'object') return;
    if (c.type !== 'cut' && c.type !== 'hard_cut') return;
    if (!Number.isInteger(c.frame)) { skipped++; return; }
    if (c.frame < 0 || c.frame >= frames) { skipped++; return; }
    cuts.push(c.frame);
  });
  cuts.sort((a, b) => a - b);
  const uniq = cuts.filter((f, i) => i === 0 || cuts[i - 1] !== f);
  if (!uniq.length) fail('cue 表里没有可用的 cut / hard_cut 帧：' + cueFile);
  return { cuts: uniq, skipped };
}

function snapToFrame(time, fps, frames) {
  const f = Math.min(frames - 1, Math.max(0, Math.round(time * fps)));
  return { time: f / fps, frame: f };
}

function planEntries(opt, main) {
  const fps = opt.fps || main.fps;
  const duration = main.duration;
  const frames = main.frames;
  const notes = [];

  if (main.kind === 'images') {
    if (opt.times) {
      if (opt.times.length !== main.count) {
        fail('images 模式下 times 的长度必须等于 images 的长度（' + main.count + '），收到 ' + opt.times.length);
      }
      const entries = opt.times.map((t, i) => ({
        time: t,
        frame: fps ? Math.round(t * fps) : null,
        index: i,
      }));
      return { entries, basis: 'images', fps: fps || null, duration: null, frames: null, notes };
    }
    const entries = [];
    for (let i = 0; i < main.count; i++) entries.push({ time: null, frame: null, index: i });
    return { entries, basis: 'images', fps: fps || null, duration: null, frames: null, notes };
  }

  if (!fps) fail('读不出帧率，请传 fps（' + main.kind + '）');

  if (opt.times) {
    const clamped = [];
    const entries = opt.times.map((t) => {
      if (t > duration + 1e-6) fail('times 里的 ' + t + 's 超出片长 0–' + duration.toFixed(3) + 's');
      const s = snapToFrame(t, fps, frames);
      if (Math.abs(s.time - t) > 1e-6) clamped.push({ asked: t, used: s.time, frame: s.frame });
      return s;
    });
    if (clamped.length) {
      notes.push('有 ' + clamped.length + ' 个 times 不在帧边界上，已吸附到最近帧：'
        + clamped.map((c) => c.asked + 's→' + c.used.toFixed(3) + 's(F' + c.frame + ')').join('、'));
    }
    return { entries, basis: 'times', fps, duration, frames, notes };
  }

  if (opt.cueFile) {
    const { cuts, skipped } = readCuts(opt.cueFile, frames);
    if (skipped) notes.push('cue 表里有 ' + skipped + ' 条 cut 因 frame 缺失或越界被跳过');
    if (cuts[0] > 0) cuts.unshift(0);
    const entries = cuts.map((f, i) => {
      const next = cuts[i + 1] !== undefined ? cuts[i + 1] : frames;
      const mid = Math.min(frames - 1, Math.max(f, Math.floor((f + next) / 2)));
      return { time: mid / fps, frame: mid };
    });
    notes.push('时间点取每个镜头的中点（本切点帧与下一刀之间的中位帧），避免正好卡在刀口上');
    return { entries, basis: 'cue-midpoints', fps, duration, frames, notes };
  }

  if (opt.mode === 'motion_strip') {
    if (opt.frame === null) fail('motion_strip 需要 frame（0 起的中心帧号）');
    if (opt.frame >= frames) fail('frame ' + opt.frame + ' 超出片长（共 ' + frames + ' 帧，最大 ' + (frames - 1) + '）');
    const want = opt.count || 5;
    const n = Math.min(want, frames);
    if (n !== want) notes.push('片子只有 ' + frames + ' 帧，count 从 ' + want + ' 收到 ' + n);
    const idealStart = opt.frame - Math.floor((n - 1) / 2);
    const start = Math.max(0, Math.min(frames - n, idealStart));
    if (start !== idealStart) {
      notes.push('中心帧贴近片头/片尾，整段平移为 ' + start + '–' + (start + n - 1) + ' 以保证连续');
    }
    const entries = [];
    for (let i = 0; i < n; i++) entries.push({ frame: start + i, time: (start + i) / fps });
    return { entries, basis: 'motion-window', fps, duration, frames, notes, windowStart: start };
  }

  const want = opt.count || 12;
  const n = Math.min(want, Math.max(1, frames));
  if (n !== want) notes.push('片子只有 ' + frames + ' 帧，count 从 ' + want + ' 收到 ' + n);
  const entries = [];
  for (let i = 0; i < n; i++) entries.push(snapToFrame(duration * (i + 0.5) / n, fps, frames));
  notes.push('没有 times / cueFile：按片长均分成 ' + n + ' 段，取每段中点，避免片头片尾的黑场与定格');
  return { entries, basis: 'uniform-bin-centers', fps, duration, frames, notes };
}

// ---------------------------------------------------------------- 拼图布局
function layoutFor(mode, tileCount, plan, opt) {
  const tileW = opt.tileWidth;
  const tileH = Math.max(32, Math.round(tileW / plan.tileAspect));
  const columns = opt.columns || (mode === 'compare_versions' ? 2
    : mode === 'motion_strip' ? Math.min(tileCount, 8) : Math.min(tileCount, 4));
  if (columns > tileCount) fail('columns ' + columns + ' 大于格子数 ' + tileCount);
  const rows = Math.ceil(tileCount / columns);
  const gap = Math.max(4, Math.round(tileW * 0.02));
  const margin = gap;
  const baseScale = Math.max(1, Math.min(3, Math.round(tileW / 160)));
  const labelH = 11 * baseScale; // 7 行字 + 上下各 2 行留白
  const width = margin * 2 + columns * tileW + (columns - 1) * gap;
  const height = margin * 2 + rows * (tileH + labelH) + (rows - 1) * gap;
  if (width > LIMITS.maxSide || height > LIMITS.maxSide) {
    fail('拼图尺寸 ' + width + '×' + height + ' 超过单边上限 ' + LIMITS.maxSide + '；减小 tileWidth 或 count');
  }
  if (width * height > LIMITS.maxPixels) {
    fail('拼图像素 ' + (width * height) + ' 超过上限 ' + LIMITS.maxPixels + '；减小 tileWidth、columns 或 count');
  }
  return { tileW, tileH, columns, rows, gap, margin, baseScale, labelH, width, height };
}

// 标签候选从长到短：放不下就换短的，不截断时间码。
function labelCandidates(entry, i, version) {
  const tag = version ? version.toUpperCase() : '#' + String(i).padStart(2, '0');
  if (entry.time === null && entry.frame === null) {
    return [tag + ' IMG' + String(entry.index != null ? entry.index : i), tag];
  }
  const sec = entry.time === null ? null : entry.time.toFixed(2) + 'S';
  if (sec && entry.frame === null) return [tag + ' ' + sec, sec];
  const fr = 'F' + String(entry.frame).padStart(3, '0');
  return sec
    ? [tag + ' ' + fr + ' ' + sec, fr + ' ' + sec, sec, fr]
    : [tag + ' ' + fr, fr];
}

function fitLabel(candidates, availW, baseScale) {
  for (let scale = baseScale; scale >= 1; scale--) {
    for (const c of candidates) {
      if (c && textWidth(c, scale) <= availW) return { text: c, scale };
    }
  }
  const text = candidates.find(Boolean) || '';
  const maxChars = Math.max(1, Math.floor((availW + 1) / ADVANCE));
  return { text: text.slice(0, maxChars), scale: 1 };
}

function drawSheet(cells, L) {
  const W = L.width;
  const H = L.height;
  const buf = Buffer.alloc(W * H * 3);
  fillRect(buf, W, H, 0, 0, W, H, COLORS.bg);
  for (const cell of cells) {
    const x = L.margin + cell.col * (L.tileW + L.gap);
    const y = L.margin + cell.row * (L.tileH + L.labelH + L.gap);
    const bandBg = cell.role === 'compare' ? COLORS.labelCompare : COLORS.label;
    fillRect(buf, W, H, x - 1, y - 1, L.tileW + 2, L.tileH + L.labelH + 2, COLORS.border);
    fillRect(buf, W, H, x, y + L.tileH, L.tileW, L.labelH, bandBg);
    blit(buf, W, H, cell.buf, L.tileW, L.tileH, x, y);
    if (cell.version) {
      const vc = cell.role === 'compare' ? COLORS.versionCompare : COLORS.version;
      fillRect(buf, W, H, x, y + L.tileH, 3 * cell.scale, L.labelH, vc);
    }
    drawText(buf, W, H, cell.textX, y + L.tileH + Math.round((L.labelH - GLYPH_H * cell.scale) / 2),
      cell.label, cell.scale, COLORS.text);
  }
  return encodePng(W, H, buf);
}

// ---------------------------------------------------------------- 取帧
async function describeSource(src, opt, tmpRoot) {
  if (src.kind === 'file') {
    checkInputFile(src.file, 'file', LIMITS.maxVideoBytes);
    const p = probe(src.file);
    return Object.assign({ kind: 'file', file: src.file }, p);
  }
  if (src.kind === 'images') {
    src.files.forEach((f, i) => checkInputFile(f, 'images[' + i + ']', LIMITS.maxImageBytes));
    const p = probeStream(src.files[0]);
    return {
      kind: 'images', files: src.files, count: src.files.length,
      width: p.width, height: p.height, fps: null, duration: null, frames: null,
    };
  }
  // demo：先渲一帧把 window.DEMO 的宽高/帧率/时长问出来，再规划时间点。
  const outDir = fs.mkdtempSync(path.join(tmpRoot, 'probe-'));
  const r = await renderStills({
    root: opt.root || process.cwd(),
    demoDir: src.demoDir,
    page: opt.page,
    query: opt.query || undefined,
    coop: opt.coop,
    times: [0],
    outDir,
  });
  return {
    kind: 'demo', demoDir: src.demoDir, width: r.width, height: r.height,
    fps: r.fps || null, duration: r.duration || null,
    frames: r.duration && r.fps ? Math.max(1, Math.round(r.duration * r.fps)) : null,
    logs: r.logs,
  };
}

async function fetchFrames(src, entries, opt, tileW, tileH, tmpRoot) {
  if (src.kind === 'file') {
    return entries.map((e) => Object.assign({ buf: grab(src.file, e.time, tileW, tileH) }, e));
  }
  if (src.kind === 'images') {
    return src.files.map((f, i) => Object.assign({ buf: grab(f, 0, tileW, tileH) }, entries[i]));
  }
  const outDir = fs.mkdtempSync(path.join(tmpRoot, 'still-'));
  const r = await renderStills({
    root: opt.root || process.cwd(),
    demoDir: src.demoDir,
    page: opt.page,
    query: opt.query || undefined,
    coop: opt.coop,
    times: entries.map((e) => e.time),
    outDir,
  });
  if (r.files.length !== entries.length) {
    fail('页面只渲出 ' + r.files.length + ' 帧，需要 ' + entries.length);
  }
  return r.files.map((f, i) => Object.assign({ buf: grab(f, 0, tileW, tileH) }, entries[i]));
}

// ---------------------------------------------------------------- 主入口
async function reviewFrames(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) fail('参数必须是一个对象');
  const mode = o.mode === undefined || o.mode === null ? 'contact_sheet' : o.mode;
  if (MODES.indexOf(mode) < 0) fail('mode 只能是 ' + MODES.join(' / ') + '，收到：' + JSON.stringify(o.mode));
  const out = readString(o.out, 'out', { asPath: true });
  if (!/\.png$/i.test(out)) fail('out 必须是 .png 路径（输出就是 PNG），收到：' + out);

  const opt = {
    mode,
    out,
    root: o.root ? readString(o.root, 'root', { asPath: true }) : null,
    page: readString(o.page, 'page', { def: 'index.html' }),
    query: o.query ? readString(o.query, 'query') : null,
    coop: !!o.coop,
    times: o.times === undefined || o.times === null ? null : readNumberArray(o.times, 'times', LIMITS.maxTimes),
    fps: o.fps === undefined || o.fps === null ? null : readNumber(o.fps, 'fps', { min: 1, max: 240 }),
    cueFile: o.cueFile ? readString(o.cueFile, 'cueFile', { asPath: true }) : null,
    count: o.count === undefined || o.count === null ? null : readNumber(o.count, 'count', { int: true, min: 1, max: LIMITS.maxCount }),
    frame: o.frame === undefined || o.frame === null ? null : readNumber(o.frame, 'frame', { int: true, min: 0 }),
    columns: o.columns === undefined || o.columns === null ? null : readNumber(o.columns, 'columns', { int: true, min: 1, max: LIMITS.maxColumns }),
    tileWidth: o.tileWidth === undefined || o.tileWidth === null
      ? 480 : readNumber(o.tileWidth, 'tileWidth', { int: true, min: LIMITS.minTileWidth, max: LIMITS.maxTileWidth }),
    force: !!o.force,
  };

  const mains = [
    ['file', o.file ? readString(o.file, 'file', { asPath: true }) : null],
    ['images', o.images ? readStringArray(o.images, 'images', LIMITS.maxImages) : null],
    ['demoDir', o.demoDir ? readString(o.demoDir, 'demoDir', { asPath: true }) : null],
  ].filter((x) => x[1]);
  if (!mains.length) fail('缺画面来源：file（MP4 路径）/ images（图片路径数组）/ demoDir（页面目录）任选一个');
  if (mains.length > 1) fail('画面来源只能给一个，同时收到：' + mains.map((m) => m[0]).join('、'));
  const mainSrc = mains[0][0] === 'file' ? { kind: 'file', file: mains[0][1] }
    : mains[0][0] === 'images' ? { kind: 'images', files: mains[0][1] }
      : { kind: 'demo', demoDir: mains[0][1] };

  const cmps = [
    ['compareFile', o.compareFile ? readString(o.compareFile, 'compareFile', { asPath: true }) : null],
    ['compareImages', o.compareImages ? readStringArray(o.compareImages, 'compareImages', LIMITS.maxImages) : null],
    ['compareDemoDir', o.compareDemoDir ? readString(o.compareDemoDir, 'compareDemoDir', { asPath: true }) : null],
  ].filter((x) => x[1]);
  if (mode === 'compare_versions') {
    if (!cmps.length) fail('compare_versions 需要对比源：compareFile / compareImages / compareDemoDir 任选一个');
    if (cmps.length > 1) fail('对比源只能给一个，同时收到：' + cmps.map((c) => c[0]).join('、'));
  } else if (cmps.length) {
    fail(mode + ' 不接受对比源（' + cmps.map((c) => c[0]).join('、') + '）；要看两版差异请用 compare_versions');
  }
  const cmpSrc = !cmps.length ? null
    : cmps[0][0] === 'compareFile' ? { kind: 'file', file: cmps[0][1] }
      : cmps[0][0] === 'compareImages' ? { kind: 'images', files: cmps[0][1] }
        : { kind: 'demo', demoDir: cmps[0][1] };

  if (mode === 'motion_strip' && mainSrc.kind === 'images') {
    fail('motion_strip 要按帧号取连续帧，不能用在 images 上；请给 file 或 demoDir');
  }
  if (mode === 'motion_strip' && opt.times) fail('motion_strip 只按连续帧取样，不接受 times');
  if (mode === 'motion_strip' && opt.cueFile) {
    fail('motion_strip 是按帧取的，不接受 cueFile；看切镜取样请用 contact_sheet + cueFile');
  }
  if (mode === 'compare_versions' && opt.columns && opt.columns !== 2) {
    fail('compare_versions 固定两列（一版一列），columns 只能省略或传 2，收到：' + opt.columns);
  }

  // 输出不能压到任何输入上；已存在的输出默认不覆盖。
  const inputs = [];
  if (mainSrc.kind === 'file') inputs.push(['file', mainSrc.file]);
  if (mainSrc.kind === 'images') mainSrc.files.forEach((f, i) => inputs.push(['images[' + i + ']', f]));
  if (cmpSrc && cmpSrc.kind === 'file') inputs.push(['compareFile', cmpSrc.file]);
  if (cmpSrc && cmpSrc.kind === 'images') cmpSrc.files.forEach((f, i) => inputs.push(['compareImages[' + i + ']', f]));
  if (opt.cueFile) inputs.push(['cueFile', opt.cueFile]);
  for (const [name, p] of inputs) {
    if (samePath(out, p)) fail('out 与输入 ' + name + ' 是同一个文件：' + p);
  }
  if (fs.existsSync(out) && !opt.force) {
    fail('输出已存在：' + out + '（确认要覆盖就传 force:true）');
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'review-frames-'));
  try {
    const main = await describeSource(mainSrc, opt, tmpRoot);
    if (!main.width || !main.height) fail('读不出画面尺寸：' + (main.file || main.demoDir));
    const plan = planEntries(opt, main);
    const notes = plan.notes.slice();
    const versionLabels = mode === 'compare_versions' ? ['V1', 'V2'] : [null];

    const entriesFor = (src) => {
      if (src.kind === 'images') {
        if (src.files.length !== plan.entries.length) {
          fail('对比图有 ' + src.files.length + ' 张，但时间点有 ' + plan.entries.length + ' 个；对比必须一一对应'
            + '（给 times 或让两边数量相同）');
        }
        return plan.entries.map((e) => ({ time: e.time, frame: null }));
      }
      const fps = src.fps;
      const frames = src.frames;
      if (!fps || !frames) fail('对比源读不出帧率/帧数：' + (src.file || src.demoDir));
      const dur = src.duration;
      if (plan.entries.some((e) => e.time === null)) {
        fail('对比成片要按时间对齐，但主版本是 images 且没给 times；请传 times（秒）指定对齐点');
      }
      return plan.entries.map((e) => {
        if (e.time >= dur) fail('对比版本未覆盖时间点 ' + e.time + 's');
        const s = snapToFrame(e.time, fps, frames);
        return { time: s.time, frame: s.frame };
      });
    };

    const cmp = cmpSrc ? await describeSource(cmpSrc, opt, tmpRoot) : null;
    const cmpEntries = cmp ? entriesFor(cmp) : null;
    if (cmp && Math.abs((cmp.width / cmp.height) - (main.width / main.height)) > 0.02) {
      notes.push('两版画幅不同（主 ' + main.width + '×' + main.height + '，对比 '
        + cmp.width + '×' + cmp.height + '），统一进同一格，多出的部分留边，不拉伸');
    }

    const tileAspect = main.width / main.height;
    const tileCount = mode === 'compare_versions' ? plan.entries.length * 2 : plan.entries.length;
    if (tileCount > LIMITS.maxTiles) {
      fail('格子数 ' + tileCount + ' 超过上限 ' + LIMITS.maxTiles + '；减小 count / times 数量');
    }
    const L = layoutFor(mode, tileCount, { tileAspect }, opt);

    const mainFrames = await fetchFrames(mainSrc, plan.entries, opt, L.tileW, L.tileH, tmpRoot);
    const cmpFrames = cmp ? await fetchFrames(cmpSrc, cmpEntries, opt, L.tileW, L.tileH, tmpRoot) : null;

    const textPad = Math.max(4, Math.round(L.tileW * 0.02));
    const cells = [];
    const tiles = [];
    const pushCell = (frame, index, row, col, role, versionTag) => {
      const cands = labelCandidates(frame, index, versionTag);
      const avail = L.tileW - textPad * 2 - (versionTag ? 6 : 0);
      const fitted = fitLabel(cands, avail, L.baseScale);
      cells.push({
        buf: frame.buf, row, col, role, version: versionTag, label: fitted.text, scale: fitted.scale,
        textX: L.margin + col * (L.tileW + L.gap) + textPad + (versionTag ? 3 : 0),
      });
      tiles.push({
        index, row, col, role,
        version: versionTag || 'main',
        time: frame.time === null ? null : Number(frame.time.toFixed(3)),
        frame: frame.frame,
        label: fitted.text,
      });
    };

    if (mode === 'compare_versions') {
      plan.entries.forEach((e, i) => {
        pushCell(mainFrames[i], i, i, 0, 'main', versionLabels[0]);
        pushCell(cmpFrames[i], i, i, 1, 'compare', versionLabels[1]);
      });
    } else {
      mainFrames.forEach((f, i) => {
        pushCell(f, i, Math.floor(i / L.columns), i % L.columns, 'main', null);
      });
    }

    const png = drawSheet(cells, L);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, png, { flag: opt.force ? 'w' : 'wx' });

    const srcLabel = (s) => (s.kind === 'file' ? s.file : s.kind === 'images' ? s.files : s.demoDir);
    return {
      out,
      mode,
      width: L.width,
      height: L.height,
      columns: L.columns,
      rows: L.rows,
      tileWidth: L.tileW,
      tileHeight: L.tileH,
      labelHeight: L.labelH,
      gap: L.gap,
      margin: L.margin,
      layoutBasis: plan.basis,
      source: srcLabel(main),
      compareSource: cmp ? srcLabel(cmp) : null,
      fps: plan.fps,
      duration: plan.duration,
      frames: plan.frames,
      tiles,
      notes,
    };
  } finally {
    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch (e) { /* 清不掉也不影响结果 */ }
  }
}

// ---------------------------------------------------------------- JSON Schema
const reviewSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['out'],
  properties: {
    mode: {
      type: 'string',
      enum: MODES,
      description: 'contact_sheet（默认，均匀/指定时间点铺格子）| motion_strip（以 frame 为中心取 count 个连续帧）| compare_versions（同时间点对齐两版）',
    },
    out: { type: 'string', description: '输出 PNG 路径（必须是 .png）；不能和任何输入同路径，已存在时需 force:true' },
    file: { type: 'string', description: '主版本成片 MP4 绝对路径（与 images / demoDir 三选一）' },
    images: {
      type: 'array', items: { type: 'string' }, maxItems: 48,
      description: '主版本已有静帧路径数组（与 file / demoDir 三选一）；顺序即格子顺序',
    },
    demoDir: { type: 'string', description: '主版本页面目录（含 index.html）；页面需暴露 window.DEMO / window.renderAt(t) / window.__ready' },
    root: { type: 'string', description: '站点根；demoDir 必须在它里面，默认当前工作目录' },
    page: { type: 'string', description: '页面文件名，默认 index.html（demoDir 用）' },
    query: { type: 'string', description: '查询串，例如 mode=webgl（demoDir 用）' },
    coop: { type: 'boolean', description: 'true 时静态服务器加 COOP/COEP 头（多线程 WASM），默认 false' },
    compareFile: { type: 'string', description: 'compare_versions 的对比版本 MP4（与 compareImages / compareDemoDir 三选一）' },
    compareImages: {
      type: 'array', items: { type: 'string' }, maxItems: 48,
      description: 'compare_versions 的对比静帧数组，数量必须与时间点相同',
    },
    compareDemoDir: { type: 'string', description: 'compare_versions 的对比版本页面目录（沿用同一 page / query / coop）' },
    times: { type: 'array', items: { type: 'number' }, maxItems: 48, description: '时间点（秒）；不给则按 cueFile 或均匀抽帧。images 模式下必须与 images 等长' },
    fps: { type: 'number', description: '覆盖探测到的帧率（只在探测不准时用）' },
    cueFile: { type: 'string', description: 'cue 表；取每个 type=cut/hard_cut 的镜头中点作为取样时间点' },
    count: { type: 'integer', description: '格子数：contact_sheet 默认 12，motion_strip 默认 5；给了 times 时不用' },
    frame: { type: 'integer', description: 'motion_strip 的中心帧（0 起）；窗口贴边时整段平移以保持连续' },
    columns: { type: 'integer', description: '每行几格：默认 contact_sheet min(count,4)、motion_strip min(count,8)、compare_versions 固定 2' },
    tileWidth: { type: 'integer', description: '单格宽度（像素），默认 480；格高按主版本画幅推，最多 1920' },
    force: { type: 'boolean', description: 'true 才允许覆盖已存在的 out；默认拒绝，避免误盖' },
  },
};

module.exports = { reviewFrames, reviewSchema };
