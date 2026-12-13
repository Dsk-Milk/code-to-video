'use strict';
// 自动验收：只核硬约束，不核创意。
// 硬约束 = 客观上坏了的东西：容器/编码不对、帧数与声明时长不符、响度超出交付窗口、真峰值削波、
//         cue 表引用的帧越界、表里声明的切点在画面上找不到、同一帧渲两次不一致。
// 创意相关的量（切点对拍偏差、静止段、黑帧、色彩覆盖）只报数字，不给通过/不通过。
// 规格一律由调用方传进来（expect），本文件不写死 10 秒 / 1920×1080 / 30 fps。

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { checks, checkCues, checkCutPicture } = require('./checks');

const BOUNDARY = '本工具只核硬约束：容器/编码、规格、帧数、响度、真峰值、cue 表自洽且与画面对得上、同一帧可复现。'
  + '创意相关的量（切点对拍偏差、静止段、黑帧、色彩覆盖）只报数字，不给通过/不通过；'
  + '观感、音色、光敏风险、构图与可读性本工具判不了，列在 needsHuman 里。';

const NEEDS_HUMAN = [
  '观感：顺滑度、冲击感、节奏感——只能由人连播确认',
  '声音：音色、底噪、爆音、左右声道异常——只能由人耳确认',
  '光敏风险（频闪段）、渐变是否刺眼、结尾淡出是否压太暗',
  '构图、层级、留白，以及画面里的字是否读得完',
];

function sh(cmd, args) {
  return spawnSync(cmd, args, { encoding: 'buffer', maxBuffer: 1 << 28 });
}

function probe(file) {
  const r = sh('ffprobe', ['-v', 'error', '-show_entries',
    'format=duration,size,bit_rate:stream=index,codec_type,codec_name,profile,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_frames,sample_rate,channels,start_time,duration',
    '-of', 'json', file]);
  if (r.status !== 0) throw new Error('ffprobe 失败：' + String(r.stderr || '').trim().split('\n')[0]);
  return JSON.parse(String(r.stdout));
}

function loudness(file) {
  const r = sh('ffmpeg', ['-nostats', '-i', file, '-vn', '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-']);
  if (r.status !== 0) return { integrated: null, lra: null, truePeak: null };
  const txt = String(r.stderr || '');
  const tail = txt.slice(txt.lastIndexOf('Summary:'));
  const num = (re) => { const m = re.exec(tail); return m ? parseFloat(m[1]) : null; };
  return { integrated: num(/I:\s+(-?[\d.]+) LUFS/), lra: num(/LRA:\s+(-?[\d.]+) LU/), truePeak: num(/Peak:\s+(-?[\d.]+) dBFS/) };
}

function grayFrames(file, w, h) {
  const r = sh('ffmpeg', ['-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', '-fps_mode', 'passthrough', '-vf', 'scale=' + w + ':' + h + ':flags=area', '-pix_fmt', 'gray', '-f', 'rawvideo', '-']);
  if (r.status !== 0) throw new Error('解码失败：' + String(r.stderr || '').trim().split('\n')[0]);
  const buf = r.stdout;
  const n = Math.floor(buf.length / (w * h));
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = buf.subarray(i * w * h, (i + 1) * w * h);
  return out;
}

function audioMono(file, sr) {
  const r = sh('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(sr), '-f', 's16le', '-']);
  if (r.status !== 0) return null;
  const buf = r.stdout;
  const n = Math.floor(buf.length / 2);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = buf.readInt16LE(i * 2) / 32768;
  return x;
}

// 能量通量 onset：10 ms 窗、2.5 ms 步，log 能量正差分的局部峰。
function onsets(x, sr) {
  const win = Math.round(sr * 0.010), hop = Math.round(sr * 0.0025);
  const n = Math.floor((x.length - win) / hop) + 1;
  if (n < 8) return [];
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const o = i * hop;
    for (let k = 0; k < win; k++) { const v = x[o + k]; s += v * v; }
    e[i] = Math.log(1 + 1000 * (s / win));
  }
  const flux = new Float32Array(n);
  for (let i = 1; i < n; i++) flux[i] = Math.max(0, e[i] - e[i - 1]);
  const sorted = Array.from(flux).sort((a, b) => a - b);
  const med = sorted[Math.floor(n / 2)];
  let mean = 0;
  for (let i = 0; i < n; i++) mean += flux[i];
  mean /= n;
  let variance = 0;
  for (let i = 0; i < n; i++) variance += (flux[i] - mean) * (flux[i] - mean);
  const thr = med + 1.5 * Math.sqrt(variance / n);
  const out = [];
  for (let i = 2; i < n - 2; i++) {
    if (flux[i] <= thr) continue;
    let isMax = true;
    for (let k = Math.max(0, i - 8); k <= Math.min(n - 1, i + 8); k++) if (flux[k] > flux[i]) { isMax = false; break; }
    if (!isMax) continue;
    const t = (i * hop + win / 2) / sr;
    if (out.length && t - out[out.length - 1] < 0.06) continue;
    out.push(t);
  }
  return out;
}

// 画面画像：160×90 面积下采样（把颗粒平均掉）→ 逐帧亮度、帧间差、切点、黑帧、最长静止段。
function analyzePicture(file) {
  const W = 160, H = 90;
  const fr = grayFrames(file, W, H);
  const n = fr.length;
  const luma = new Float32Array(n);
  const diff = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const f = fr[i];
    for (let k = 0; k < f.length; k++) s += f[k];
    luma[i] = s / f.length;
  }
  for (let i = 1; i < n; i++) {
    let s = 0;
    const a = fr[i - 1], b = fr[i];
    for (let k = 0; k < a.length; k++) { const d = a[k] - b[k]; s += d < 0 ? -d : d; }
    diff[i] = s / a.length;
  }
  // 强跳变：帧间差进全片前 15%，且是 ±2 帧内的局部峰。
  // 实测这支片子用帧间差分不开「切点」和「镜头内大事件」：声明切点的差值 17.6–33.6，
  // 镜头内事件（锁定闪白、大字砸入）15.9–19.5，量级重叠。
  // 所以这里只做两件事：给 cue 表核「声明的切点处确实有跳变」（硬约束），
  // 以及把全片强跳变的帧列出来（只报不判，由模型自己分辨是切点还是镜头内事件）。
  const sorted = Array.from(diff.slice(1)).sort((a, b) => a - b);
  const p85 = sorted.length ? sorted[Math.floor(sorted.length * 0.85)] : 0;
  const jumpFloor = Math.max(3, p85);
  const cuts = [];
  for (let i = 1; i < n; i++) {
    if (diff[i] <= jumpFloor) continue;
    let isMax = true;
    for (let k = Math.max(1, i - 2); k <= Math.min(n - 1, i + 2); k++) if (diff[k] > diff[i]) { isMax = false; break; }
    if (isMax) cuts.push(i);
  }
  // 全片分位数只标出候选运动事件。核实剪辑点时先把每个 5×5 块平均，抑制纹理抖动。
  function coarse(f) {
    let sum = 0;
    for (let y = 0; y < H; y += 5) for (let x = 0; x < W; x += 5) {
      let cell = 0;
      for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) {
        const i = (y + dy) * W + x + dx;
        cell += fr[f][i] - fr[f - 1][i];
      }
      sum += Math.abs(cell);
    }
    return sum / (W * H);
  }
  function baseline(start, end) {
    const values = [];
    for (let i = Math.max(start, 1); i < Math.min(end, n); i++) values.push(coarse(i));
    values.sort((a,b) => a-b);
    return values.length ? values[Math.floor(values.length / 2)] : Infinity;
  }
  function cutEvidence(frame) {
    if (frame <= 0 || frame >= n) return { frame, status: 'fail', reason: '没有可比较的前后帧' };
    const local = Math.min(baseline(frame-5,frame),baseline(frame+1,frame+6));
    const delta = coarse(frame);
    const threshold = Math.max(3, Number.isFinite(local) ? local * 2 : 0);
    const status = delta >= threshold ? 'pass' : diff[frame] < 0.5 ? 'fail' : 'unchecked';
    return { frame, delta, threshold, status };
  }
  const black = [];
  for (let i = 0; i < n; i++) if (luma[i] < 2) black.push(i);
  let best = 0, bestStart = -1, cur = 0, curStart = -1;
  for (let i = 1; i < n; i++) {
    if (diff[i] < 1.0) {
      if (cur === 0) curStart = i;
      cur++;
      if (cur > best) { best = cur; bestStart = curStart; }
    } else cur = 0;
  }
  return { frames: n, luma, diff, cuts, jumpFloor, cutEvidence, black, staticSpan: { frames: best, start: bestStart } };
}

function parseRate(s) {
  if (typeof s !== 'string' || !s.includes('/')) return null;
  const [a, b] = s.split('/').map(Number);
  return b ? a / b : null;
}

function decodePngRgb(file) {
  const info = probe(file);
  const v = (info.streams || []).find((s) => s.codec_type === 'video');
  if (!v) throw new Error('无法读取 PNG 信息：' + file);
  const r = sh('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  if (r.status !== 0) throw new Error('PNG 解码失败：' + file);
  return { width: v.width, height: v.height, buf: r.stdout };
}

function comparePng(fileA, fileB) {
  const shaA = crypto.createHash('sha256').update(fs.readFileSync(fileA)).digest('hex');
  const shaB = crypto.createHash('sha256').update(fs.readFileSync(fileB)).digest('hex');
  if (shaA === shaB) {
    return { byteIdentical: true, sizeMatch: true, maxChannelDiff: 0, diffPixels: 0, totalPixels: null };
  }
  const a = decodePngRgb(fileA);
  const b = decodePngRgb(fileB);
  if (a.width !== b.width || a.height !== b.height || a.buf.length !== b.buf.length) {
    return { byteIdentical: false, sizeMatch: false, maxChannelDiff: 255, diffPixels: null, totalPixels: null };
  }
  const totalPixels = a.width * a.height;
  let maxChannelDiff = 0;
  let diffPixels = 0;
  for (let i = 0; i < a.buf.length; i += 3) {
    const dr = Math.abs(a.buf[i] - b.buf[i]);
    const dg = Math.abs(a.buf[i + 1] - b.buf[i + 1]);
    const db = Math.abs(a.buf[i + 2] - b.buf[i + 2]);
    const m = dr > dg ? (dr > db ? dr : db) : (dg > db ? dg : db);
    if (m > 0) {
      diffPixels++;
      if (m > maxChannelDiff) maxChannelDiff = m;
    }
  }
  return { byteIdentical: false, sizeMatch: true, maxChannelDiff, diffPixels, totalPixels };
}

async function verifyFilm(o) {
  const file = o.file;
  if (!file || !fs.existsSync(file)) throw new Error('成片不存在：' + file);
  const ex = o.expect || {};
  const { push, skip, facts, result } = checks();
  const finish = () => result(NEEDS_HUMAN, BOUNDARY);
  const p = probe(file);
  const v = (p.streams || []).find(s => s.codec_type === 'video');
  const a = (p.streams || []).find(s => s.codec_type === 'audio');
  if (!v) { push('video.present', false, '无视频流', '有视频流'); return finish(); }
  const fps = parseRate(v.r_frame_rate) || parseRate(v.avg_frame_rate);
  const frames = v.nb_frames == null ? null : Number(v.nb_frames);
  const dur = Number(p.format?.duration);
  const videoDuration = Number(v.duration);
  facts.video = { codec:v.codec_name, profile:v.profile, width:v.width, height:v.height, pix_fmt:v.pix_fmt,
    fps, frames, duration:dur, streamDuration:videoDuration, bit_rate:Number(p.format?.bit_rate)||null, size:Number(p.format?.size)||null };
  const pix = ex.pixFmt || 'yuv420p';
  push('video.codec', v.codec_name === 'h264' && (pix === 'any' || v.pix_fmt === pix), v.codec_name + '/' + v.pix_fmt, 'h264/' + pix);
  if (ex.width != null || ex.height != null) {
    push('video.size', (ex.width == null || v.width === ex.width) && (ex.height == null || v.height === ex.height),
      v.width+'x'+v.height, (ex.width ?? '*')+'x'+(ex.height ?? '*'));
  } else skip('video.size','未声明尺寸');
  if (ex.fps != null) push('video.fps', fps ? Math.abs(fps-ex.fps)<1e-6 : null, fps, ex.fps);
  else skip('video.fps','未声明目标帧率');
  if (!fps) { push('video.rateReadable',null,'无法取得帧率','有效帧率'); return finish(); }
  let pic;
  try { pic = analyzePicture(file); }
  catch (e) { push('video.decode', null, e.message,'完整逐帧解码'); return finish(); }
  const targetFrames = ex.frames ?? (ex.duration != null && ex.fps != null ? Math.round(ex.duration * ex.fps) : null);
  push('video.frames', pic.frames > 0 && (targetFrames == null || pic.frames === targetFrames), pic.frames, targetFrames ?? '至少 1 帧');
  if (frames != null) push('video.headerFrames', frames === pic.frames, frames, pic.frames);
  if (ex.frames != null && ex.fps != null && ex.duration != null) {
    push('video.declaredFrames', ex.frames === Math.round(ex.duration * ex.fps), ex.frames, Math.round(ex.duration * ex.fps));
  }
  const targetDuration = ex.duration ?? (pic.frames / fps);
  function checkDuration(id, value, target, tolerance = 1 / fps) {
    const available = Number.isFinite(value) && Number.isFinite(target);
    push(id, available ? Math.abs(value-target) <= tolerance + 1e-6 : null,
      available ? value : '无法获得时长', { seconds: target, tolerance });
  }
  checkDuration('container.duration',dur,targetDuration);
  checkDuration('video.duration',videoDuration,targetDuration);
  checkDuration('video.decodedDuration',videoDuration,pic.frames / fps);
  facts.picture = { decodedFrames:pic.frames, strongJumps:pic.cuts, jumpFloor:pic.jumpFloor,
    jumpNote:'全片强跳变仅提示检查。声明的切点使用局部帧差单独核实。',
    blackFrames:pic.black, longestStaticSpan:pic.staticSpan,
    lumaMin:Math.min(...pic.luma), lumaMax:Math.max(...pic.luma) };

  const requireAudio = ex.audio !== false;
  push('audio.present', Boolean(a) === requireAudio, Boolean(a), requireAudio);
  if (a) facts.audio = { codec:a.codec_name, sample_rate:Number(a.sample_rate), channels:a.channels, duration:Number(a.duration) };
  let x2 = null;
  if (requireAudio && a) {
    push('audio.format', a.codec_name === 'aac' && Number(a.sample_rate) === 48000 && a.channels === 2,
      a.codec_name + ' ' + a.sample_rate + 'Hz ' + a.channels + 'ch', 'aac 48000Hz 2ch');
    const tol = Math.max(1/fps, 1024 / (Number(a.sample_rate)||48000));
    checkDuration('audio.duration',Number(a.duration),targetDuration,tol);
    checkDuration('audio.videoDuration',Number(a.duration),videoDuration,tol);
    const offset = Number(a.start_time) - Number(v.start_time);
    facts.avOffsetSec = offset;
    push('audio.start', Number.isFinite(offset) ? Math.abs(offset) <= tol + 1e-6 : null, offset, {seconds:0,tolerance:tol});
    const L = loudness(file);
    facts.loudness = L;
    if (ex.loudness != null) {
      const tolerance = ex.loudnessTolerance ?? 1;
      push('audio.loudness', L.integrated == null ? null : Math.abs(L.integrated-ex.loudness)<=tolerance, L.integrated, ex.loudness+' ±'+tolerance+' LUFS');
    } else skip('audio.loudness','未声明目标响度');
    const limit = ex.truePeakMax ?? -1;
    const samples = sh('ffmpeg', ['-v','error','-xerror','-i',file,'-map','0:a:0','-f','f32le','-']);
    let pk = null;
    if (samples.status === 0 && samples.stdout.length >= 4) {
      pk = 0;
      for (let i=0; i+4<=samples.stdout.length; i+=4) pk = Math.max(pk, Math.abs(samples.stdout.readFloatLE(i)));
    }
    facts.samplePeak = pk;
    push('audio.truePeak', L.truePeak == null ? (pk === 0 ? true : null) : L.truePeak <= limit,
      pk === 0 ? '-inf' : L.truePeak, '≤ '+limit+' dBTP');
    push('audio.noClip', pk == null ? null : pk < 1, pk, '每个声道峰值 < 1.0');
    x2 = audioMono(file,48000);
  } else if (ex.loudness != null || ex.truePeakMax != null) {
    push('audio.targets',false,'无音轨或要求无音轨','音频指标要求音轨存在');
  } else skip('audio.measure','无音轨或要求无音轨');

  if (o.cueFile) {
    const cues = checkCues(o.cueFile, fps, pic.frames, (id, ...rest) =>
      push(id === 'frame.inRange' ? 'cue.framesInRange' : 'cue.' + id, ...rest));
    if (cues) {
      facts.declaredCuts = cues.declaredCuts;
      checkCutPicture(pic,cues.declaredCuts,push,facts,'cue.declaredCutsPresent');
    }
  } else skip('cue','未提供 cueFile');
  const refCuts = facts.declaredCuts?.length ? facts.declaredCuts : pic.cuts;
  if (x2 && refCuts.length) {
    const on = onsets(x2, 48000);
    facts.onsets = on.length;
    facts.cutVsOnsetBasis = (facts.declaredCuts && facts.declaredCuts.length) ? 'cue 表声明的切点' : '全片强跳变帧';
    facts.cutVsOnsetMs = refCuts.map((c) => {
      const t = c / (fps || 30);
      let best = null;
      for (const o2 of on) { const d = (t - o2) * 1000; if (best === null || Math.abs(d) < Math.abs(best)) best = d; }
      return { frame: c, ms: best === null ? null : Math.round(best * 10) / 10 };
    });
  }

  if (o.demoDir) {
    const maxDiffAllowed = o.determinismMaxDiff != null ? Number(o.determinismMaxDiff) : 1;
    const expectedLabel = maxDiffAllowed === 0
      ? '同一帧渲两次逐字节相同'
      : '同一帧渲两次最大通道差 ≤ ' + maxDiffAllowed + '（允许 GPU ±' + maxDiffAllowed + ' 灰阶舍入）';
    let tmp = null;
    try {
      const { renderStills } = require('./cdp-render.js');
      const bounds = [0, ...(facts.declaredCuts || []).filter(f => f > 0 && f < pic.frames), pic.frames];
      const midpoints = bounds.slice(1).map((f,i) => Math.floor((f + bounds[i] - 1) / 2));
      const points = new Set([0, pic.frames-1]);
      for (let i=0; i<Math.min(5,midpoints.length); i++) points.add(midpoints[Math.floor((i+0.5)*midpoints.length/Math.min(5,midpoints.length))]);
      if (midpoints.length < 3) for (const f of [0.25,0.5,0.75]) points.add(Math.floor(f*pic.frames));
      const times = o.times?.length ? o.times : Array.from(points).sort((a,b)=>a-b).map(f => f / fps);
      if (times.some(t => !Number.isFinite(t) || t < 0 || t >= pic.frames / fps)) throw new Error('检查时间超出实际帧范围');
      if (!Number.isInteger(maxDiffAllowed) || maxDiffAllowed < 0 || maxDiffAllowed > 255) throw new Error('容差应为 0 至 255 的整数');
      const renderRoot = o.root ? path.resolve(o.root) : path.dirname(path.resolve(o.demoDir));
      tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'verify-'));
      const d1 = path.join(tmp, 'a'), d2 = path.join(tmp, 'b');
      const baseOpt = { root: renderRoot, demoDir: o.demoDir, page: o.page || 'index.html', query: o.query, scale: o.scale, coop: o.coop, times };
      const r1 = await renderStills(Object.assign({}, baseOpt, { outDir: d1 }));
      const r2 = await renderStills(Object.assign({}, baseOpt, { outDir: d2 }));
      const details = r1.files.map((f, i) => Object.assign({ time: times[i] }, comparePng(f, r2.files[i])));
      const allByteIdentical = details.length === times.length && details.every((d) => d.byteIdentical);
      const worstDiff = details.reduce((m, d) => Math.max(m, d.maxChannelDiff), 0);
      const ok = maxDiffAllowed === 0 ? allByteIdentical : details.length === times.length &&
        details.every(d => d.sizeMatch && d.maxChannelDiff <= maxDiffAllowed);
      const measuredLabel = allByteIdentical
        ? '两次渲染 sha256 全部相同'
        : '最大通道差 ' + worstDiff + '（差异像素 ' + details.map((d) => d.diffPixels).join('/') + '）';
      push('determinism', ok, measuredLabel, expectedLabel);
      facts.determinismTimes = times;
      facts.determinism = details;
    } catch (e) {
      push('determinism', null, '渲染失败：' + String(e.message || e), expectedLabel);
    } finally {
      if (tmp) { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* 清理失败不影响结论 */ } }
    }
  } else if (o.times != null || o.determinismMaxDiff != null) {
    push('determinism',null,'缺少 demoDir','需要源页面才能复测');
  } else skip('determinism','未提供 demoDir');
  skip('fonts','字体回退与缺字需在源页面或画面上另查');
  return finish();
}

module.exports = { verifyFilm, comparePng, analyzePicture, onsets, audioMono, loudness, probe, parseRate, BOUNDARY, NEEDS_HUMAN };
