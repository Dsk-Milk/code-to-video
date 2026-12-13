'use strict';
// 成片音频的客观读数：逐声道峰值/ RMS、L/R 相关性与单声道折叠损失、实际静音区间、
// 六段能量占比、频谱重心随时间、突发峰值位置。
// 只用 Node 内置；PCM 由 measure-audio.js 用 ffmpeg 解码成 f32le 后按块喂进来。
// 这里全部是事实（dBFS / dB / Hz / 秒），不判断好不好听，也不改音频。

const FLOOR_DB = -120;
const SILENCE_BLOCK_SEC = 0.02;
const SILENCE_THRESHOLD_DB = -60;
const SILENCE_MIN_SEC = 0.2;
const TRANSIENT_ABS_DB = -20;
const TRANSIENT_EXCESS_DB = 10;
const TRANSIENT_CLUSTER_SEC = 0.08;
const TRANSIENT_MAX_PEAKS = 6;
const CENTROID_SERIES_MAX = 64;
const FFT_SIZE = 2048;

// 与 skills/code-to-video/scripts/audio/mgaudio/qc.py 的 BANDS 一致（Hz，上限开区间）。
const BANDS = [
  ['sub', 20, 60],
  ['bass', 60, 250],
  ['lowmid', 250, 2000],
  ['presence', 2000, 5000],
  ['brilliance', 5000, 12000],
  ['air', 12000, 20000],
];

const clampDb = (amp) => {
  if (!(amp > 0)) return FLOOR_DB;
  const v = 20 * Math.log10(amp);
  return v < FLOOR_DB ? FLOOR_DB : v;
};

const round = (v, d = 2) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  const f = 10 ** d;
  const r = Math.round(v * f) / f;
  return r === 0 ? 0 : r;
};

function makeFft(n) {
  const levels = Math.round(Math.log2(n));
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < levels; b++) r = (r << 1) | ((i >> b) & 1);
    rev[i] = r >>> 0;
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = Math.sin((2 * Math.PI * i) / n);
  }
  return function fft(re, im) {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        const tr = re[i]; re[i] = re[j]; re[j] = tr;
        const ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const c = cos[k];
          const s = sin[k];
          const a = i + j;
          const b = a + half;
          const tr = re[b] * c + im[b] * s;
          const ti = im[b] * c - re[b] * s;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  };
}

function median(sorted) {
  if (!sorted.length) return null;
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[idx];
}

/**
 * 建一个流式分析器。调用方按 interleaved Float32 块喂 push()，最后 finish()。
 * @param {{sampleRate:number, channels:number, estimatedDurationSec?:number}} cfg
 */
function createAnalyzer(cfg) {
  const sr = cfg.sampleRate;
  const ch = cfg.channels;
  if (!(sr > 0)) throw new Error('分析器需要正的采样率');
  if (ch !== 1 && ch !== 2) throw new Error('分析器只接受 1 或 2 声道，收到 ' + ch);

  // 长片降分辨率：频谱只用来看走向，静音/突发仍按 20 ms 块全分辨率算。
  const est = cfg.estimatedDurationSec;
  const hop = est && est > 120 ? FFT_SIZE : FFT_SIZE / 2;
  const fft = makeFft(FFT_SIZE);
  const win = new Float64Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1));

  const stftBuf = [];
  for (let c = 0; c < ch; c++) stftBuf.push(new Float32Array(FFT_SIZE));
  let stftFill = 0;
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  const pow = new Float64Array(FFT_SIZE / 2 + 1);
  const binHz = sr / FFT_SIZE;

  const peakAbs = new Float64Array(ch);
  const sumSq = new Float64Array(ch);
  const sum = new Float64Array(ch);
  const clipped = new Float64Array(ch);

  let sumLR = 0;
  let sumL = 0;
  let sumR = 0;
  let sumL2 = 0;
  let sumR2 = 0;
  let sumMidSq = 0;
  let sumSideSq = 0;
  let peakMid = 0;
  let peakSide = 0;

  const blockSize = Math.max(1, Math.round(SILENCE_BLOCK_SEC * sr));
  let blockFill = 0;
  let blockMax = 0;
  let blockMaxCh = 0;
  const blockDb = [];
  const blockCh = [];
  let samples = 0;

  const frames = [];
  const bandSum = new Float64Array(BANDS.length);
  let bandTotal = 0;

  function frameSpectrum(tSec) {
    pow.fill(0);
    for (let c = 0; c < ch; c++) {
      const buf = stftBuf[c];
      for (let i = 0; i < FFT_SIZE; i++) {
        re[i] = buf[i] * win[i];
        im[i] = 0;
      }
      fft(re, im);
      for (let k = 0; k <= FFT_SIZE / 2; k++) pow[k] += re[k] * re[k] + im[k] * im[k];
    }
    let total = 0;
    let weighted = 0;
    for (let k = 0; k <= FFT_SIZE / 2; k++) {
      const f = k * binHz;
      if (f < 20 || f > 20000) continue;
      total += pow[k];
      weighted += f * pow[k];
    }
    if (!(total > 0)) return;
    bandTotal += total;
    for (let b = 0; b < BANDS.length; b++) {
      const lo = BANDS[b][1];
      const hi = BANDS[b][2];
      const k0 = Math.max(0, Math.ceil(lo / binHz));
      const k1 = Math.min(FFT_SIZE / 2, Math.ceil(hi / binHz) - 1);
      let e = 0;
      for (let k = k0; k <= k1; k++) e += pow[k];
      bandSum[b] += e;
    }
    frames.push({ t: tSec, centroid: weighted / total });
  }

  function push(interleaved) {
    const n = Math.floor(interleaved.length / ch);
    for (let i = 0; i < n; i++) {
      const base = i * ch;
      let localMax = 0;
      let localCh = 0;
      for (let c = 0; c < ch; c++) {
        const x = interleaved[base + c];
        const a = x < 0 ? -x : x;
        if (a > peakAbs[c]) peakAbs[c] = a;
        sumSq[c] += x * x;
        sum[c] += x;
        if (a >= 0.999) clipped[c]++;
        if (a > localMax) { localMax = a; localCh = c; }
        stftBuf[c][stftFill] = x;
      }

      if (ch === 2) {
        const l = interleaved[base];
        const r = interleaved[base + 1];
        sumLR += l * r;
        sumL += l;
        sumR += r;
        sumL2 += l * l;
        sumR2 += r * r;
        const m = (l + r) * 0.5;
        const s = (l - r) * 0.5;
        sumMidSq += m * m;
        sumSideSq += s * s;
        if (Math.abs(m) > peakMid) peakMid = Math.abs(m);
        if (Math.abs(s) > peakSide) peakSide = Math.abs(s);
      } else {
        const l = interleaved[base];
        sumLR += l * l;
        sumL += l;
        sumR += l;
        sumL2 += l * l;
        sumR2 += l * l;
        sumMidSq += l * l;
        if (Math.abs(l) > peakMid) peakMid = Math.abs(l);
      }

      if (localMax > blockMax) { blockMax = localMax; blockMaxCh = localCh; }
      blockFill++;
      if (blockFill === blockSize) {
        blockDb.push(clampDb(blockMax));
        blockCh.push(blockMaxCh);
        blockFill = 0;
        blockMax = 0;
        blockMaxCh = 0;
      }

      samples++;
      stftFill++;
      if (stftFill === FFT_SIZE) {
        frameSpectrum((samples - FFT_SIZE + FFT_SIZE / 2) / sr);
        for (let c = 0; c < ch; c++) stftBuf[c].copyWithin(0, hop, FFT_SIZE);
        stftFill = FFT_SIZE - hop;
      }
    }
  }

  function flushTailBlock() {
    // 结尾不足一个完整块的部分单独算一块，避免最后一截静音被判成有声。
    if (blockFill > 0) {
      const dur = blockFill / sr;
      if (dur >= SILENCE_BLOCK_SEC * 0.5) {
        blockDb.push(clampDb(blockMax));
        blockCh.push(blockMaxCh);
      }
      blockFill = 0;
    }
  }

  function finish() {
    flushTailBlock();
    const durationSec = samples / sr;
    const perChannel = [];
    for (let c = 0; c < ch; c++) {
      perChannel.push({
        channel: c,
        peak_dBFS: round(clampDb(peakAbs[c]), 2),
        rms_dBFS: round(clampDb(Math.sqrt(sumSq[c] / Math.max(1, samples))), 2),
        dcOffset: round(sum[c] / Math.max(1, samples), 6),
        clippedSamples: clipped[c],
      });
    }

    const rmsL2 = sumL2 / Math.max(1, samples);
    const rmsR2 = sumR2 / Math.max(1, samples);
    const meanL = sumL / Math.max(1, samples);
    const meanR = sumR / Math.max(1, samples);
    const cov = sumLR / Math.max(1, samples) - meanL * meanR;
    const varL = rmsL2 - meanL * meanL;
    const varR = rmsR2 - meanR * meanR;
    let correlation = null;
    if (ch === 2 && varL > 1e-12 && varR > 1e-12) correlation = round(cov / Math.sqrt(varL * varR), 3);

    const midRms = Math.sqrt(sumMidSq / Math.max(1, samples));
    const sideRms = Math.sqrt(sumSideSq / Math.max(1, samples));
    const refRms = Math.sqrt((rmsL2 + rmsR2) / 2);
    const monoLoss = refRms > 0 ? 20 * Math.log10(midRms / refRms) : null;
    const monoLossDb = monoLoss === null ? null : round(monoLoss < FLOOR_DB ? FLOOR_DB : monoLoss, 2);

    let monoVerdict = 'ok';
    if (ch === 1) monoVerdict = 'mono';
    else if (monoLossDb !== null && monoLossDb <= -30) monoVerdict = 'cancel';
    else if (monoLossDb !== null && monoLossDb <= -6) monoVerdict = 'check';

    const blockDur = blockSize / sr;
    const silenceIntervals = [];
    let runStart = -1;
    for (let i = 0; i < blockDb.length; i++) {
      const silent = blockDb[i] <= SILENCE_THRESHOLD_DB;
      if (silent && runStart < 0) runStart = i;
      if (!silent && runStart >= 0) {
        const start = runStart * blockDur;
        const end = Math.min(durationSec, i * blockDur);
        if (end - start >= SILENCE_MIN_SEC - 1e-9) silenceIntervals.push({ startSec: round(start, 3), endSec: round(end, 3), durationSec: round(end - start, 3) });
        runStart = -1;
      }
    }
    if (runStart >= 0) {
      const start = runStart * blockDur;
      if (durationSec - start >= SILENCE_MIN_SEC - 1e-9) {
        silenceIntervals.push({ startSec: round(start, 3), endSec: round(durationSec, 3), durationSec: round(durationSec - start, 3) });
      }
    }
    const silenceTotal = silenceIntervals.reduce((a, v) => a + v.durationSec, 0);

    const bands = {};
    const silent = !(bandTotal > 0);
    for (let b = 0; b < BANDS.length; b++) {
      bands[BANDS[b][0]] = silent ? null : round((100 * bandSum[b]) / bandTotal, 2);
    }

    const cents = frames.map((f) => f.centroid).sort((a, b) => a - b);
    const centroid = frames.length
      ? {
          meanHz: round(frames.reduce((a, f) => a + f.centroid, 0) / frames.length, 1),
          medianHz: round(median(cents), 1),
          p10Hz: round(percentile(cents, 10), 1),
          p90Hz: round(percentile(cents, 90), 1),
          minHz: round(cents[0], 1),
          maxHz: round(cents[cents.length - 1], 1),
        }
      : null;
    let series = null;
    if (frames.length) {
      const n = Math.min(CENTROID_SERIES_MAX, frames.length);
      const tSec = [];
      const centroidHz = [];
      for (let b = 0; b < n; b++) {
        const a = Math.floor((b * frames.length) / n);
        const z = Math.max(a + 1, Math.floor(((b + 1) * frames.length) / n));
        let tc = 0;
        let cc = 0;
        for (let i = a; i < z; i++) { tc += frames[i].t; cc += frames[i].centroid; }
        tSec.push(round(tc / (z - a), 3));
        centroidHz.push(round(cc / (z - a), 1));
      }
      series = { hopSec: round(hop / sr, 4), tSec, centroidHz };
    }

    const localWindow = Math.max(1, Math.round(0.25 / blockDur));
    const candidates = [];
    for (let i = 0; i < blockDb.length; i++) {
      const a = Math.max(0, i - localWindow);
      const z = Math.min(blockDb.length, i + localWindow + 1);
      const around = blockDb.slice(a, z).slice().sort((x, y) => x - y);
      const med = median(around);
      if (blockDb[i] < TRANSIENT_ABS_DB) continue;
      if (med !== null && blockDb[i] - med < TRANSIENT_EXCESS_DB) continue;
      candidates.push({ i, tSec: (i + 0.5) * blockDur, dBFS: blockDb[i], medianDb: med, channel: blockCh[i] });
    }
    candidates.sort((x, y) => y.dBFS - x.dBFS);
    const picked = [];
    for (const c of candidates) {
      if (picked.some((p) => Math.abs(p.tSec - c.tSec) < TRANSIENT_CLUSTER_SEC)) continue;
      picked.push(c);
    }
    picked.sort((x, y) => x.tSec - y.tSec);
    const transientPeaks = picked.slice(0, TRANSIENT_MAX_PEAKS).map((p) => ({
      timeSec: round(p.tSec, 3),
      dBFS: round(p.dBFS, 1),
      channel: p.channel,
      excessDb: round(p.dBFS - p.medianDb, 1),
    }));

    return {
      timeOrigin: 'firstDecodedSample',
      durationSec: round(durationSec, 3),
      peak: {
        samplePeak_dBFS: round(clampDb(Math.max(...peakAbs)), 2),
        rms_dBFS: round(clampDb(Math.sqrt(Array.from(sumSq).reduce((a, v) => a + v, 0) / Math.max(1, samples * ch))), 2),
        clippedSamples: Array.from(clipped).reduce((a, v) => a + v, 0),
        perChannel,
      },
      stereo: {
        correlation,
        midRms_dBFS: round(clampDb(midRms), 2),
        sideRms_dBFS: round(clampDb(sideRms), 2),
        monoSumPeak_dBFS: round(clampDb(peakMid), 2),
        monoSumLoss_dB: monoLossDb,
        verdict: monoVerdict,
      },
      silence: {
        threshold_dBFS: SILENCE_THRESHOLD_DB,
        minDurationSec: SILENCE_MIN_SEC,
        totalSec: round(silenceTotal, 3),
        count: silenceIntervals.length,
        intervals: silenceIntervals.slice(0, 20),
        omitted: Math.max(0, silenceIntervals.length - 20),
      },
      bands: {
        edgesHz: BANDS.map(([name, lo, hi]) => ({ name, lo, hi })),
        percent: bands,
        silent,
        note: 'percent = 该频段能量占 20–20000 Hz 总能量的比例（中/侧声道功率和，跨全部分析帧累加）',
      },
      centroid,
      centroidSeries: series,
      transients: {
        absoluteThreshold_dBFS: TRANSIENT_ABS_DB,
        excessThreshold_dB: TRANSIENT_EXCESS_DB,
        clusterSec: TRANSIENT_CLUSTER_SEC,
        count: picked.length,
        peaks: transientPeaks,
        truncated: picked.length > transientPeaks.length,
      },
    };
  }

  return { push, finish };
}

module.exports = {
  createAnalyzer,
  BANDS,
  LIMITS: {
    FLOOR_DB,
    SILENCE_BLOCK_SEC,
    SILENCE_THRESHOLD_DB,
    SILENCE_MIN_SEC,
    TRANSIENT_ABS_DB,
    TRANSIENT_EXCESS_DB,
    TRANSIENT_CLUSTER_SEC,
    TRANSIENT_MAX_PEAKS,
    CENTROID_SERIES_MAX,
    FFT_SIZE,
  },
};
