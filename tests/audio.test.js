'use strict';
// 自包含验收：用合成 WAV 做正反例，node --test 直接跑。
// 临时文件只写在工程内的 .tmp-audio-tests-* 目录，after 钩子删掉。
// 断言的都是可独立复算的事实（dBFS/秒/相关性），不是实现输出的自证。

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { measureAudio } = require('../lib/measure-audio.js');

const SR = 48000;
const DIR = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-audio-tests-'));

after(() => {
  fs.rmSync(DIR, { recursive: true, force: true });
});

function sine(n, freq, amp) {
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const v = amp * 32767 * Math.sin((2 * Math.PI * freq * i) / SR);
    out[i] = Math.max(-32768, Math.min(32767, Math.round(v)));
  }
  return out;
}

function zeros(n) {
  return new Int16Array(n);
}

function add(a, b) {
  const out = new Int16Array(a.length);
  for (let i = 0; i < a.length; i++) {
    out[i] = Math.max(-32768, Math.min(32767, a[i] + b[i]));
  }
  return out;
}

function negate(a) {
  const out = new Int16Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = Math.max(-32768, -a[i]);
  return out;
}

function concat(...parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Int16Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function writeWav(name, channelData) {
  const ch = channelData.length;
  const n = channelData[0].length;
  const bytes = 44 + n * ch * 2;
  const buf = Buffer.alloc(bytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(bytes - 8, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(ch, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * ch * 2, 28);
  buf.writeUInt16LE(ch * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * ch * 2, 40);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      buf.writeInt16LE(channelData[c][i], o);
      o += 2;
    }
  }
  const file = path.join(DIR, name);
  fs.writeFileSync(file, buf);
  return file;
}

const sec = (x) => Math.round(x * SR);

test('默认参数：返回结构不变，不做 detailed 分析', async () => {
  const f = writeWav('default.wav', [sine(sec(1), 440, 0.5), sine(sec(1), 440, 0.5)]);
  const r = await measureAudio(f);
  assert.equal(typeof r.integratedLUFS, 'number');
  assert.equal(typeof r.truePeak_dBTP, 'number');
  assert.ok(!('analysis' in r), '默认调用不应多出 analysis 字段');
});

test('双声道独立峰值与相关性：L/R 各自量，不合并', async () => {
  const f = writeWav('stereo.wav', [sine(sec(2), 440, 0.5), sine(sec(2), 660, 0.25)]);
  const a = (await measureAudio(f, undefined, true)).analysis;
  assert.equal(a.decoded.channels, 2);
  assert.ok(Math.abs(a.peak.perChannel[0].peak_dBFS - -6.02) < 0.1, '左声道峰值应约 -6.02 dBFS');
  assert.ok(Math.abs(a.peak.perChannel[1].peak_dBFS - -12.04) < 0.1, '右声道峰值应约 -12.04 dBFS');
  assert.ok(Math.abs(a.stereo.correlation) < 0.02, '440 Hz 与 660 Hz 在整周期内相关性应约 0');
  // 不相关时单声道折叠损失 = 20log10(1/√2) = -3.01 dB（由定义可复算）
  assert.ok(Math.abs(a.stereo.monoSumLoss_dB - -3.01) < 0.25);
});

test('同相双声道：相关性 1，单声道折叠无损失', async () => {
  const s = sine(sec(1.5), 440, 0.4);
  const f = writeWav('same.wav', [s, s]);
  const a = (await measureAudio(f, undefined, true)).analysis;
  assert.ok(a.stereo.correlation >= 0.999);
  assert.ok(Math.abs(a.stereo.monoSumLoss_dB) < 0.05);
  assert.ok(Math.abs(a.stereo.monoSumPeak_dBFS - a.peak.perChannel[0].peak_dBFS) < 0.05);
});

test('反相双声道：相关性接近 -1，单声道相消，但不当成静音', async () => {
  const l = sine(sec(1.5), 440, 0.5);
  const f = writeWav('anti.wav', [l, negate(l)]);
  const a = (await measureAudio(f, undefined, true)).analysis;
  assert.ok(a.stereo.correlation <= -0.999, '反相相关性应为 -1');
  assert.ok(a.stereo.monoSumLoss_dB <= -60, '单声道折叠损失应接近下限');
  assert.ok(a.stereo.monoSumPeak_dBFS <= -100, '相加后的单声道峰值应几乎为零');
  assert.equal(a.stereo.verdict, 'cancel');
  assert.equal(a.silence.count, 0, '反相不是静音，不能按单声道和中点判静音');
});

test('单声道文件：声道数 1，相关性无定义，折叠损失 0', async () => {
  const f = writeWav('mono.wav', [sine(sec(1), 440, 0.5)]);
  const a = (await measureAudio(f, undefined, true)).analysis;
  assert.equal(a.decoded.channels, 1);
  assert.equal(a.peak.perChannel.length, 1);
  assert.equal(a.stereo.correlation, null);
  assert.equal(a.stereo.monoSumLoss_dB, 0);
  assert.equal(a.stereo.verdict, 'mono');
});

test('数字静音：给出完整静音区间，无突发', async () => {
  const f = writeWav('silence.wav', [zeros(sec(1.2)), zeros(sec(1.2))]);
  const a = (await measureAudio(f, undefined, true)).analysis;
  assert.equal(a.silence.count, 1);
  assert.ok(a.silence.intervals[0].startSec <= 0.03);
  assert.ok(a.silence.intervals[0].endSec >= 1.17);
  assert.ok(a.silence.totalSec >= 1.15);
  assert.equal(a.bands.silent, true);
  assert.equal(a.transients.count, 0);
  assert.equal(a.stereo.correlation, null, '全零时相关性无定义');
  assert.ok(a.peak.samplePeak_dBFS <= -110);
});

test('持续音不误报静音；两段空隙位置与时长达标', async () => {
  const tone = () => sine(sec(0.5), 440, 0.5);
  const f = writeWav('gaps.wav', [
    concat(tone(), zeros(sec(0.4)), tone(), zeros(sec(0.3)), tone()),
    concat(tone(), zeros(sec(0.4)), tone(), zeros(sec(0.3)), tone()),
  ]);
  const a = (await measureAudio(f, undefined, true)).analysis;
  assert.equal(a.silence.count, 2, '只能报两个真实空隙，持续音内部不能报');
  const [g1, g2] = a.silence.intervals;
  assert.ok(Math.abs(g1.startSec - 0.5) <= 0.05);
  assert.ok(Math.abs(g1.endSec - 0.9) <= 0.05);
  assert.ok(Math.abs(g1.durationSec - 0.4) <= 0.05);
  assert.ok(Math.abs(g2.startSec - 1.4) <= 0.05);
  assert.ok(Math.abs(g2.endSec - 1.7) <= 0.05);
  assert.ok(Math.abs(a.silence.totalSec - 0.7) <= 0.08);
});

test('频率跳变：频谱重心随时间上升', async () => {
  const f = writeWav('jump.wav', [
    concat(sine(sec(1), 220, 0.3), sine(sec(1), 4000, 0.3)),
    concat(sine(sec(1), 220, 0.3), sine(sec(1), 4000, 0.3)),
  ]);
  const a = (await measureAudio(f, undefined, true)).analysis;
  const series = a.centroidSeries;
  assert.ok(series && series.tSec.length > 5);
  const pick = (t) => {
    let best = 0;
    for (let i = 1; i < series.tSec.length; i++) {
      if (Math.abs(series.tSec[i] - t) < Math.abs(series.tSec[best] - t)) best = i;
    }
    return series.centroidHz[best];
  };
  assert.ok(pick(0.3) < 600, '前半段重心应靠近 220 Hz');
  assert.ok(pick(1.7) > 3000, '后半段重心应靠近 4000 Hz');
  assert.ok(a.centroid.p90Hz > a.centroid.p10Hz * 5);
  assert.ok(a.bands.percent.presence > 10, '4 kHz 段应有可观能量');
});

test('突发峰值：位置落在两个短促尖峰上，平稳段不报', async () => {
  const n = sec(2);
  const base = sine(n, 200, 0.03);
  const bursts = zeros(n);
  for (const at of [0.6, 1.4]) {
    const off = sec(at);
    const b = sine(sec(0.06), 1000, 0.85);
    for (let i = 0; i < b.length; i++) bursts[off + i] = b[i];
  }
  const mixed = add(base, bursts);
  const f = writeWav('burst.wav', [mixed, mixed]);
  const a = (await measureAudio(f, undefined, true)).analysis;
  assert.ok(a.transients.count >= 2, '两个尖峰都应被检出');
  const near = (t) => a.transients.peaks.some((p) => Math.abs(p.timeSec - t) <= 0.05);
  assert.ok(near(0.6), '第一个突发位置');
  assert.ok(near(1.4), '第二个突发位置');
  assert.ok(!a.transients.peaks.some((p) => Math.abs(p.timeSec - 1.0) <= 0.1), '平稳段不能误报');
  assert.ok(a.transients.peaks.every((p) => p.dBFS > -10));
});

test('短文件边界：短于一个 FFT 窗也能返回', async () => {
  const f = writeWav('short.wav', [sine(sec(0.05), 440, 0.5), sine(sec(0.05), 440, 0.5)]);
  const a = (await measureAudio(f, undefined, true)).analysis;
  assert.ok(Math.abs(a.durationSec - 0.05) <= 0.01);
  assert.ok(a.decoded.frames > 0);
});

test('多声道输入：说明降混来源，仍给双声道读数', async () => {
  const f = writeWav('quad.wav', [
    sine(sec(0.5), 440, 0.4),
    sine(sec(0.5), 660, 0.3),
    zeros(sec(0.5)),
    zeros(sec(0.5)),
  ]);
  const a = (await measureAudio(f, undefined, true)).analysis;
  assert.equal(a.decoded.sourceChannels, 4);
  assert.equal(a.decoded.channels, 2);
  assert.equal(a.decoded.downmixed, true);
  assert.equal(a.peak.perChannel.length, 2);
});

test('失败路径：文件不存在时明确抛错', async () => {
  await assert.rejects(
    () => measureAudio(path.join(DIR, 'nope.wav'), undefined, true),
    /ffmpeg|失败|ENOENT|no such/i
  );
});
