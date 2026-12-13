'use strict';
// 量成片的综合响度、严格真峰值、LRA，以及音视频流的起始时间差。
// 响度用 ffmpeg ebur128（成片解码后量，不是母带 WAV）；音画偏移是容器层两条流 start_time 之差。
// 第三个参数 detailed=true 时，再把 PCM 解成 f32le 交给 audio-analysis 算逐声道/相关性/静音/频段/
// 频谱重心/突发峰值；默认 false 时一个字节都不多解，返回结构与旧版完全一致。

const { spawn } = require('node:child_process');
const { createAnalyzer } = require('./audio-analysis.js');

function run(cmd, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const to = setTimeout(() => { p.kill(); reject(new Error(cmd + ' 超时')); }, timeoutMs);
    p.stdout.on('data', (d) => { out += d.toString(); });
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('error', (e) => { clearTimeout(to); reject(e); });
    p.on('close', (code) => { clearTimeout(to); resolve({ code, out, err }); });
  });
}

// 解码成 f32le 流式喂给分析器。时间轴原点是「该音频流第一个解码样本」，不是容器 t=0；
// 容器层偏移见返回的 avOffsetSec / analysis.decoded.streamStartTimeSec。
function decodePcm(file, timeoutMs, channels, onFrames) {
  return new Promise((resolve, reject) => {
    const args = ['-v', 'error', '-nostdin', '-i', file, '-map', '0:a:0'];
    if (channels > 2) args.push('-ac', '2');
    args.push('-f', 'f32le', '-acodec', 'pcm_f32le', 'pipe:1');
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    let tail = Buffer.alloc(0);
    const to = setTimeout(() => { p.kill(); reject(new Error('ffmpeg 解码 PCM 超时')); }, timeoutMs);
    p.stdout.on('data', (d) => {
      const buf = tail.length ? Buffer.concat([tail, d]) : d;
      const usable = buf.length - (buf.length % 4);
      if (usable > 0) {
        const f32 = new Float32Array(usable / 4);
        for (let i = 0; i < f32.length; i++) f32[i] = buf.readFloatLE(i * 4);
        try { onFrames(f32); } catch (e) { p.kill(); clearTimeout(to); reject(e); return; }
      }
      tail = buf.subarray(usable);
    });
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('error', (e) => { clearTimeout(to); reject(e); });
    p.on('close', (code) => {
      clearTimeout(to);
      if (code !== 0) reject(new Error('ffmpeg 解码 PCM 失败：' + err.slice(-800)));
      else resolve();
    });
  });
}

async function measureAudio(file, timeoutMs = 600000, detailed = false) {
  const r = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-map', '0:a:0',
    '-af', 'ebur128=peak=true', '-f', 'null', '-'], timeoutMs);
  if (r.code !== 0) throw new Error('ffmpeg ebur128 失败：' + r.err.slice(-800));
  const at = r.err.lastIndexOf('Summary:');
  if (at < 0) throw new Error('ffmpeg 没有输出 ebur128 Summary');
  const tail = r.err.slice(at);
  const num = (re) => { const m = tail.match(re); return m ? parseFloat(m[1]) : null; };
  const result = {
    file,
    integratedLUFS: num(/I:\s+(-?[\d.]+) LUFS/),
    LRA: num(/LRA:\s+(-?[\d.]+) LU/),
    truePeak_dBTP: num(/Peak:\s+(-?[\d.]+) dBFS/),
    avOffsetSec: null,
    streams: null,
  };

  const p = await run('ffprobe', ['-v', 'error', '-show_entries',
    'stream=codec_type,codec_name,sample_rate,channels,start_time,duration', '-of', 'json', file], 120000);
  if (p.code === 0) {
    try {
      const streams = JSON.parse(p.out).streams || [];
      result.streams = streams;
      const a = streams.find((s) => s.codec_type === 'audio');
      const v = streams.find((s) => s.codec_type === 'video');
      if (a && v && a.start_time !== undefined && v.start_time !== undefined) {
        result.avOffsetSec = +(parseFloat(a.start_time) - parseFloat(v.start_time)).toFixed(6);
      }
    } catch (e) { /* ffprobe 输出解析不了就只报响度 */ }
  }
  if (detailed) {
    const audio = (result.streams || []).find((s) => s.codec_type === 'audio');
    const sr = audio ? Number(audio.sample_rate) : NaN;
    const sourceChannels = audio ? Number(audio.channels) : NaN;
    if (!(sr > 0) || !(sourceChannels > 0)) {
      throw new Error('detailed 分析需要音频流的采样率与声道数（ffprobe 没读到），请先确认文件里有音频流');
    }
    const downmixed = sourceChannels > 2;
    const channels = downmixed ? 2 : sourceChannels;
    const est = audio.duration !== undefined ? parseFloat(audio.duration) : NaN;
    const analyzer = createAnalyzer({
      sampleRate: sr,
      channels,
      estimatedDurationSec: Number.isFinite(est) && est > 0 ? est : undefined,
    });
    let frames = 0;
    await decodePcm(file, timeoutMs, sourceChannels, (f32) => {
      frames += f32.length / channels;
      analyzer.push(f32);
    });
    result.analysis = {
      decoded: {
        sampleRate: sr,
        channels,
        sourceChannels,
        downmixed,
        frames,
        streamStartTimeSec: audio.start_time !== undefined ? parseFloat(audio.start_time) : null,
      },
      ...analyzer.finish(),
    };
  }
  return result;
}

module.exports = { measureAudio };
