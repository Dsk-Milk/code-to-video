'use strict';
// cue 表一致性：只核「表自己说得通」和「表与片子对得上」，不核创意。
// 不要求某一种 schema：只要每条有整数 frame（标准里硬切用帧号做主键），其余字段随意。
// 切点离拍点多远、静止段多长、镜头多少个——只报数字，不给通过/不通过。

const { checks, checkCues, checkCutPicture } = require('./checks');
const { analyzePicture, onsets, audioMono, probe, parseRate, BOUNDARY, NEEDS_HUMAN } = require('./verify-film.js');

function cueValidate(o) {
  const fps = Number(o.fps);
  if (!Number.isFinite(fps) || fps <= 0) throw new Error('fps 必须是正数');
  const frames = o.frames != null ? Number(o.frames) : Math.round(Number(o.duration) * fps);
  if (!Number.isInteger(frames) || frames <= 0) throw new Error('frames 或 duration 必须给一个');
  const { push, skip, facts, result } = checks();
  if (o.frames != null && o.duration != null) push('duration.frames.agree', frames === Math.round(o.duration * fps), frames, Math.round(o.duration * fps));
  const cues = checkCues(o.cueFile, fps, frames, push);
  if (!cues) return result(NEEDS_HUMAN, BOUNDARY);
  Object.assign(facts, { fps, frames }, cues);
  const cutFrames = cues.declaredCuts;
  if (o.videoFile) {
    try {
      const track = probe(o.videoFile).streams.find(s=>s.codec_type==='video');
      const actualFps = parseRate(track?.r_frame_rate) || parseRate(track?.avg_frame_rate);
      push('picture.fps', actualFps ? Math.abs(actualFps-fps)<1e-6 : null, actualFps, fps);
      const pic = analyzePicture(o.videoFile);
      push('picture.frames', pic.frames === frames, pic.frames, frames);
      facts.detectedCuts = pic.cuts;
      checkCutPicture(pic, cutFrames, push, facts, 'picture.declaredCutsPresent');
      facts.jumpNote = '全片高分位的局部峰值只用于定位复看。核实已声明的切点使用两侧局部基线。';
      facts.longestStaticSpan = pic.staticSpan;
      facts.blackFrames = pic.black;
    } catch (e) {
      push('picture.readable', false, String(e.message || e), '能解码');
    }
  } else skip('picture.declaredCutsPresent', '未提供 videoFile');

  if (o.audioFile) {
    try {
      const x = audioMono(o.audioFile, 48000);
      if (!x) push('audio.readable', false, '解不出音频', '能解码');
      else {
        const on = onsets(x, 48000);
        facts.onsets = on.length;
        facts.cutVsOnsetMs = cutFrames.map((f) => {
          const t = f / fps;
          let best = null;
          for (const o2 of on) { const d = (t - o2) * 1000; if (best === null || Math.abs(d) < Math.abs(best)) best = d; }
          return { frame: f, ms: best === null ? null : Math.round(best * 10) / 10 };
        });
      }
    } catch (e) {
      push('audio.readable', false, String(e.message || e), '能解码');
    }
  } else skip('audio.onsets', '未提供 audioFile');

  return result(NEEDS_HUMAN, BOUNDARY);
}

module.exports = { cueValidate };
