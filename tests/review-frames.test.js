'use strict';
// review_frames 的测试：node --test，不装依赖。
// 测试片一律建在工作区内的临时目录，跑完整体删掉（不留残留）。

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { reviewFrames, reviewSchema } = require('../lib/review-frames.js');
const { chromePath } = require('../lib/paths.js');

const REPO = path.resolve(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(REPO, '.tmp-review-frames-'));
const FIX = path.join(TMP, 'fix');
const OUT = path.join(TMP, 'out');

function ff(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('造测试片失败：' + String(r.stderr || '').trim().split('\n')[0]);
  return r;
}

fs.mkdirSync(FIX, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

// 纯色静帧：颜色固定，拼图里能按像素认出是哪一格。
const RED = path.join(FIX, 'red.png');
const BLUE = path.join(FIX, 'blue.png');
const GREEN_PORTRAIT = path.join(FIX, 'portrait.png');
ff(['-f', 'lavfi', '-i', 'color=c=red:s=160x90', '-frames:v', '1', RED]);
ff(['-f', 'lavfi', '-i', 'color=c=0x3366ff:s=160x90', '-frames:v', '1', BLUE]);
ff(['-f', 'lavfi', '-i', 'color=c=0x33cc55:s=90x160', '-frames:v', '1', GREEN_PORTRAIT]);
// 同一张图的第二份拷贝：用来证明「只有时间码变了」时画面区一个像素都不动。
const RED_COPY = path.join(FIX, 'red-copy.png');
fs.copyFileSync(RED, RED_COPY);

// 逐帧变化的测试片：10 fps / 2 s / 20 帧，用来核帧号与时间码。
const CLIP = path.join(FIX, 'clip.mp4');
const CLIP_B = path.join(FIX, 'clip-b.mp4');
ff(['-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=10:duration=2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '20', CLIP]);
ff(['-f', 'lavfi', '-i', 'smptebars=size=160x90:rate=10:duration=2', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '20', CLIP_B]);

// cut 表：0 与 10 两刀，总 20 帧 ⇒ 中点 5 与 15；另混入一条非切点、一条越界切点。
const CUES = path.join(FIX, 'cues.json');
fs.writeFileSync(CUES, JSON.stringify([
  { type: 'cue', frame: 3 },
  { type: 'cut', frame: 0 },
  { type: 'hard_cut', frame: 10 },
  { type: 'cut', frame: 99 },
], null, 1));

test.after(() => {
  fs.rmSync(TMP, { recursive: true, force: true });
});

// ---------------------------------------------------------------- 读图工具
function imageInfo(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file],
    { encoding: 'utf8' });
  assert.equal(r.status, 0, 'ffprobe 读不了 ' + file + '：' + r.stderr);
  const [w, h] = r.stdout.trim().split(',').map(Number);
  return { w, h };
}

function loadRgb(file) {
  const { w, h } = imageInfo(file);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { maxBuffer: 1 << 28 });
  assert.equal(r.status, 0, '解码失败：' + file);
  assert.equal(r.stdout.length, w * h * 3, '像素字节数不对：' + file);
  return { w, h, d: r.stdout };
}

function px(o, x, y) {
  const i = (Math.round(y) * o.w + Math.round(x)) * 3;
  return [o.d[i], o.d[i + 1], o.d[i + 2]];
}

function assertNear(actual, expected, tol, label) {
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(actual[i] - expected[i]) <= tol,
      label + '：通道 ' + i + ' 期望 ' + expected[i] + '±' + tol + '，实际 ' + actual[i]
      + '（整像素 ' + actual.join(',') + '）');
  }
}

// 标签带里「亮到像字」的像素数：底色 24/26/34，字 236/240/246。
function ink(o, x0, y0, w, h) {
  let n = 0;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const i = (y * o.w + x) * 3;
      if (o.d[i] + o.d[i + 1] + o.d[i + 2] > 320) n++;
    }
  }
  return n;
}

function regionDiff(a, ax, ay, b, bx, by, w, h) {
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((ay + y) * a.w + (ax + x)) * 3;
      const j = ((by + y) * b.w + (bx + x)) * 3;
      if (a.d[i] !== b.d[j] || a.d[i + 1] !== b.d[j + 1] || a.d[i + 2] !== b.d[j + 2]) n++;
    }
  }
  return n;
}

// 由返回的布局反推第 col/row 格的画面框与标签框，测试不另算一套几何。
function tileBox(r, col, row) {
  return { x: r.margin + col * (r.tileWidth + r.gap), y: r.margin + row * (r.tileHeight + r.labelHeight + r.gap) };
}
function bandBox(r, col, row) {
  const t = tileBox(r, col, row);
  return { x: t.x, y: t.y + r.tileHeight, w: r.tileWidth, h: r.labelHeight };
}

function tmpOut(name) {
  const p = path.join(OUT, name);
  fs.rmSync(p, { force: true });
  return p;
}

// ---------------------------------------------------------------- 契约
test('reviewSchema 是公开契约：object / additionalProperties:false / 三种 mode', () => {
  assert.equal(reviewSchema.type, 'object');
  assert.equal(reviewSchema.additionalProperties, false);
  assert.deepEqual(reviewSchema.required, ['out']);
  assert.deepEqual(reviewSchema.properties.mode.enum, ['contact_sheet', 'motion_strip', 'compare_versions']);
  for (const key of ['file', 'images', 'demoDir', 'root', 'page', 'query', 'coop', 'times', 'fps',
    'cueFile', 'count', 'frame', 'columns', 'tileWidth', 'force', 'out',
    'compareFile', 'compareImages', 'compareDemoDir']) {
    assert.ok(reviewSchema.properties[key], 'schema 少了参数 ' + key);
  }
});

// ---------------------------------------------------------------- 图片
test('图片输入：铺格、时间码带、返回的布局与实际像素一致', async () => {
  const out = tmpOut('images.png');
  const r = await reviewFrames({
    mode: 'contact_sheet', images: [RED, BLUE], out, tileWidth: 240,
  });

  assert.equal(path.isAbsolute(r.out), true);
  assert.equal(r.out, out);
  assert.equal(r.columns, 2);
  assert.equal(r.rows, 1);
  assert.equal(r.mode, 'contact_sheet');
  assert.equal(r.layoutBasis, 'images');
  assert.equal(r.tiles.length, 2);
  assert.equal(r.tiles[0].version, 'main');

  const png = loadRgb(out);
  assert.equal(png.w, r.width, '返回宽度要与 PNG 实际宽度一致');
  assert.equal(png.h, r.height, '返回高度要与 PNG 实际高度一致');
  assert.equal(r.tileHeight, Math.round(r.tileWidth / (160 / 90)), '格高按主画幅推');

  // 第一格是红、第二格是蓝：顺序就是输入顺序，且被缩放到整格宽度。
  const b0 = tileBox(r, 0, 0);
  const b1 = tileBox(r, 1, 0);
  assertNear(px(png, b0.x + r.tileWidth / 2, b0.y + r.tileHeight / 2), [253, 0, 0], 12, '第 1 格中心');
  assertNear(px(png, b1.x + r.tileWidth / 2, b1.y + r.tileHeight / 2), [50, 99, 254], 12, '第 2 格中心');

  // 格子之间是底色，不是画面：说明格子边界与间距真实生效。
  assertNear(px(png, b0.x + r.tileWidth + Math.floor(r.gap / 2), b0.y + 10), [16, 16, 20], 2, '格间距');

  // 标签带：底色可辨、有字、且两块带的字不一样（序号不同）。
  const band0 = bandBox(r, 0, 0);
  const band1 = bandBox(r, 1, 0);
  assertNear(px(png, band0.x + 2, band0.y + 2), [24, 26, 34], 2, '标签底色');
  const ink0 = ink(png, band0.x, band0.y, band0.w, band0.h);
  const ink1 = ink(png, band1.x, band1.y, band1.w, band1.h);
  assert.ok(ink0 > 50, '第 1 格标签带要有字，实际亮点 ' + ink0);
  assert.ok(ink1 > 50, '第 2 格标签带要有字，实际亮点 ' + ink1);
  assert.ok(regionDiff(png, band0.x, band0.y, png, band1.x, band1.y, band0.w, band0.h) > 20,
    '两格标签内容要不一样（#00 与 #01）');
  assert.match(r.tiles[0].label, /#00/);
  assert.match(r.tiles[1].label, /#01/);
});

test('图片输入：不同时间点只改时间码，画面一个像素不变', async () => {
  const out = tmpOut('images-times.png');
  const r = await reviewFrames({
    mode: 'contact_sheet', images: [RED, RED_COPY], times: [0, 1], fps: 30, out, tileWidth: 240,
  });
  assert.equal(r.tiles.length, 2);
  assert.deepEqual(r.tiles.map((t) => t.frame), [0, 30]);
  assert.deepEqual(r.tiles.map((t) => t.time), [0, 1]);
  assert.notEqual(r.tiles[0].label, r.tiles[1].label);

  const png = loadRgb(out);
  const b0 = tileBox(r, 0, 0);
  const b1 = tileBox(r, 1, 0);
  // 同一张图：画面区域逐像素相同
  assert.equal(regionDiff(png, b0.x, b0.y, png, b1.x, b1.y, r.tileWidth, r.tileHeight), 0,
    '同一张图的画面区不该有差异');
  // 标签带：时间码不同 ⇒ 像素必须不同（这正是「时间码真的画进去了」的证据）
  const n0 = bandBox(r, 0, 0);
  const n1 = bandBox(r, 1, 0);
  assert.ok(regionDiff(png, n0.x, n0.y, png, n1.x, n1.y, n0.w, n0.h) > 20,
    '0.00S 与 1.00S 的标签带像素应不同');
  assert.match(r.tiles[0].label, /F000/);
  assert.match(r.tiles[1].label, /F030/);
});

// ---------------------------------------------------------------- MP4
test('MP4 均匀抽帧：帧号递增、时间码进标签、格子内容确实不同', async () => {
  const out = tmpOut('mp4.png');
  const r = await reviewFrames({ mode: 'contact_sheet', file: CLIP, out, tileWidth: 200, count: 6, columns: 3 });

  assert.equal(r.layoutBasis, 'uniform-bin-centers');
  assert.equal(r.fps, 10);
  assert.equal(r.duration, 2);
  assert.equal(r.frames, 20);
  assert.equal(r.columns, 3);
  assert.equal(r.rows, 2);
  assert.equal(r.tiles.length, 6, '没给 times 时按 count 均匀抽');
  const frames = r.tiles.map((t) => t.frame);
  for (let i = 1; i < frames.length; i++) assert.ok(frames[i] > frames[i - 1], '帧号必须递增：' + frames.join(','));
  for (const t of r.tiles) {
    assert.ok(t.frame >= 0 && t.frame < 20, '帧号越界：' + t.frame);
    assert.equal(t.time, Number((t.frame / 10).toFixed(3)));
    assert.match(t.label, new RegExp('F' + String(t.frame).padStart(3, '0')));
  }

  const png = loadRgb(out);
  const first = tileBox(r, 0, 0);
  const last = tileBox(r, 2, 1);
  assert.ok(regionDiff(png, first.x, first.y, png, last.x, last.y, r.tileWidth, r.tileHeight) > 100,
    '相隔最远的两格画面应不同');
  for (let row = 0; row < r.rows; row++) {
    for (let col = 0; col < r.columns; col++) {
      const band = bandBox(r, col, row);
      assert.ok(ink(png, band.x, band.y, band.w, band.h) > 50, '第 ' + row + '/' + col + ' 格要有帧号');
    }
  }
});

test('times 不在帧边界：吸附到最近帧并如实报告', async () => {
  const out = tmpOut('snap.png');
  const r = await reviewFrames({ mode: 'contact_sheet', file: CLIP, times: [0.12, 1.28], out, tileWidth: 160 });
  assert.deepEqual(r.tiles.map((t) => t.frame), [1, 13]);
  assert.deepEqual(r.tiles.map((t) => t.time), [0.1, 1.3]);
  assert.equal(r.layoutBasis, 'times');
  assert.ok(r.notes.join(' ').includes('吸附'), '要说明吸附过：' + r.notes.join(' / '));
});

test('motion_strip：以 frame 为中心取 count 个连续帧', async () => {
  const out = tmpOut('strip.png');
  const r = await reviewFrames({ mode: 'motion_strip', file: CLIP, frame: 4, count: 5, out, tileWidth: 160 });
  assert.equal(r.layoutBasis, 'motion-window');
  assert.deepEqual(r.tiles.map((t) => t.frame), [2, 3, 4, 5, 6]);
  assert.deepEqual(r.tiles.map((t) => t.time), [0.2, 0.3, 0.4, 0.5, 0.6]);
  assert.equal(r.columns, 5, 'motion_strip 默认排成一条');
  assert.equal(r.rows, 1);
  const png = loadRgb(out);
  for (let col = 0; col < r.columns; col++) {
    const band = bandBox(r, col, 0);
    assert.ok(ink(png, band.x, band.y, band.w, band.h) > 40, '每格都有帧号');
  }
});

test('motion_strip：窗口贴片头时整段平移，宁可不居中也不重复帧', async () => {
  const out = tmpOut('strip-edge.png');
  const r = await reviewFrames({ mode: 'motion_strip', file: CLIP, frame: 0, count: 5, out, tileWidth: 160 });
  assert.deepEqual(r.tiles.map((t) => t.frame), [0, 1, 2, 3, 4]);
  assert.ok(r.notes.join(' ').includes('平移'), '要说明整段平移过：' + r.notes.join(' / '));
});

test('cueFile：cut/hard_cut 取镜头中点，非切点与越界条目被跳过', async () => {
  const out = tmpOut('cue.png');
  const r = await reviewFrames({ mode: 'contact_sheet', file: CLIP, cueFile: CUES, out, tileWidth: 200 });
  assert.equal(r.layoutBasis, 'cue-midpoints');
  assert.deepEqual(r.tiles.map((t) => t.frame), [5, 15], '两刀 0/10、总 20 帧 ⇒ 中点 5 与 15');
  assert.deepEqual(r.tiles.map((t) => t.time), [0.5, 1.5]);
  assert.ok(r.notes.join(' ').includes('跳过'), '越界切点要报告：' + r.notes.join(' / '));
});

test('cue 没有 0 帧切点时也要覆盖首镜',async()=>{
  const cueFile=path.join(FIX,'one-cut.json');
  fs.writeFileSync(cueFile,JSON.stringify([{type:'cut',frame:10}]));
  const r=await reviewFrames({file:CLIP,cueFile,out:tmpOut('first.png')});
  assert.deepEqual(r.tiles.map(t=>t.frame),[5,15]);
});
test('比较片缺少指定时间点时不能冒用尾帧，连续动作不接受离散时间',async()=>{
  await assert.rejects(reviewFrames({mode:'compare_versions',images:[RED],times:[2.5],compareFile:CLIP,out:tmpOut('short.png')}),/覆盖/);
  await assert.rejects(reviewFrames({mode:'motion_strip',file:CLIP,times:[0,1.2],frame:5,out:tmpOut('sparse.png')}),/times/);
});

// ---------------------------------------------------------------- 对比
test('compare_versions：同时间点并排，两个版本标记可辨', async () => {
  const out = tmpOut('compare.png');
  const r = await reviewFrames({
    mode: 'compare_versions', file: CLIP, compareFile: CLIP_B, times: [0.2, 0.6], out, tileWidth: 200,
  });
  assert.equal(r.columns, 2, '对比模式一版一列');
  assert.equal(r.rows, 2, '每个时间点一行');
  assert.equal(r.tiles.length, 4);
  assert.deepEqual(r.tiles.map((t) => t.version), ['V1', 'V2', 'V1', 'V2']);
  // 同一行两格时间相同：这是「对齐」的可核证据
  assert.equal(r.tiles[0].time, r.tiles[1].time);
  assert.equal(r.tiles[2].time, r.tiles[3].time);
  assert.notEqual(r.tiles[0].time, r.tiles[2].time);
  assert.match(r.tiles[0].label, /^V1 /);
  assert.match(r.tiles[1].label, /^V2 /);

  const png = loadRgb(out);
  // 版本标记不只靠字：V1/V2 的标签底色不同
  const b0 = bandBox(r, 0, 0);
  const b1 = bandBox(r, 1, 0);
  assertNear(px(png, b0.x + 8, b0.y + 2), [24, 26, 34], 3, 'V1 标签底色');
  assertNear(px(png, b1.x + 8, b1.y + 2), [36, 27, 24], 3, 'V2 标签底色');
  // 两版画面确实不同（同一时间点）
  assert.ok(regionDiff(png, tileBox(r, 0, 0).x, tileBox(r, 0, 0).y,
    png, tileBox(r, 1, 0).x, tileBox(r, 1, 0).y, r.tileWidth, r.tileHeight) > 100,
  '同一时间点的两版画面应不同');
});

test('compare_versions：主版本是静帧又没给 times 时，不该偷偷全按 0s 对齐', async () => {
  await assert.rejects(
    () => reviewFrames({
      mode: 'compare_versions', images: [RED], compareFile: CLIP_B, out: tmpOut('cmp-no-times.png'), tileWidth: 160,
    }),
    /请传 times（秒）指定对齐点/,
  );
});

test('compare_versions：对比静帧数量与时间点对不上就报错', async () => {
  await assert.rejects(
    () => reviewFrames({
      mode: 'compare_versions', file: CLIP, compareImages: [RED, BLUE],
      times: [0.1, 0.5, 0.9], out: tmpOut('cmp-bad.png'), tileWidth: 160,
    }),
    /对比图有 2 张，但时间点有 3 个/,
  );
});

// ---------------------------------------------------------------- 不拉伸
test('画面不拉伸：竖幅静帧放进横幅格子时刻左右留边', async () => {
  const out = tmpOut('letterbox.png');
  const r = await reviewFrames({
    mode: 'contact_sheet', images: [RED, GREEN_PORTRAIT], out, tileWidth: 240,
  });
  const png = loadRgb(out);
  const portraitBox = tileBox(r, 1, 0);
  const midY = portraitBox.y + r.tileHeight / 2;
  // 竖幅 90×160 缩到高 135 ⇒ 宽约 76，两侧各留约 82 像素底色
  assertNear(px(png, portraitBox.x + 4, midY), [16, 16, 20], 3, '竖幅格左侧应留底色（没拉伸）');
  assertNear(px(png, portraitBox.x + r.tileWidth - 5, midY), [16, 16, 20], 3, '竖幅格右侧应留底色（没拉伸）');
  assertNear(px(png, portraitBox.x + r.tileWidth / 2, midY), [49, 202, 83], 14, '竖幅格中心是原图');
  // 横幅格（160×90）铺满整格，没有留边
  const landscapeBox = tileBox(r, 0, 0);
  assertNear(px(png, landscapeBox.x + 3, landscapeBox.y + r.tileHeight / 2), [253, 0, 0], 12,
    '横幅格不该留边');
});

// ---------------------------------------------------------------- 输出安全
test('输出不压输入；已存在默认拒绝，force 才覆盖', async () => {
  await assert.rejects(
    () => reviewFrames({ mode: 'contact_sheet', images: [RED], out: RED, tileWidth: 160 }),
    /out 与输入 images\[0\] 是同一个文件/,
  );
  await assert.rejects(
    () => reviewFrames({ mode: 'contact_sheet', file: CLIP, out: CLIP, tileWidth: 160 }),
    /out 必须是 \.png 路径/,
  );

  // 同一份输入的硬链接即便名称不同，也不能被 force 覆盖。
  const source = tmpOut('protected.png');
  const alias = tmpOut('alias.png');
  fs.copyFileSync(RED, source);
  fs.linkSync(source, alias);
  await assert.rejects(
    () => reviewFrames({ images: [source], out: alias, tileWidth: 160, force: true }),
    /out 与输入 images\[0\] 是同一个文件/,
  );
  assert.deepEqual(fs.readFileSync(source), fs.readFileSync(RED));

  const out = tmpOut('exists.png');
  await reviewFrames({ mode: 'contact_sheet', images: [RED], out, tileWidth: 160 });
  const before = fs.statSync(out).mtimeMs;
  await assert.rejects(
    () => reviewFrames({ mode: 'contact_sheet', images: [RED], out, tileWidth: 160 }),
    /输出已存在/,
  );
  await new Promise((res) => setTimeout(res, 12));
  await reviewFrames({ mode: 'contact_sheet', images: [BLUE], out, tileWidth: 160, force: true });
  assert.ok(fs.statSync(out).mtimeMs > before, 'force:true 应真的重写');
  const png = loadRgb(out);
  assertNear(px(png, 5 + 80, 5 + 45), [50, 99, 254], 12, '覆盖后应该是新图');
});

// ---------------------------------------------------------------- 负例
test('负例：来源与参数校验', async () => {
  const base = { out: tmpOut('neg.png'), tileWidth: 160 };
  const cases = [
    [{ mode: 'contact_sheet' }, /缺画面来源/],
    [{ mode: 'contact_sheet', file: CLIP, images: [RED] }, /画面来源只能给一个/],
    [{ mode: 'nope', file: CLIP }, /mode 只能是/],
    [{ file: CLIP, out: tmpOut('neg.jpg') }, /out 必须是 \.png 路径/],
    [{ file: CLIP, times: [5] }, /times 里的 5s 超出片长/],
    [{ file: CLIP, times: [] }, /times 必须是非空数字数组/],
    [{ file: CLIP, count: 99 }, /count 不能大于 48/],
    [{ file: CLIP, tileWidth: 20 }, /tileWidth 不能小于 48/],
    [{ file: CLIP, tileWidth: 4000 }, /tileWidth 不能大于 1920/],
    [{ file: CLIP, columns: 0 }, /columns 不能小于 1/],
    [{ mode: 'motion_strip', file: CLIP }, /motion_strip 需要 frame/],
    [{ mode: 'motion_strip', file: CLIP, frame: 500 }, /超出片长/],
    [{ mode: 'motion_strip', images: [RED], frame: 1 }, /不能用在 images 上/],
    [{ mode: 'motion_strip', file: CLIP, frame: 1, cueFile: CUES }, /不接受 cueFile/],
    [{ mode: 'compare_versions', file: CLIP }, /需要对比源/],
    [{ mode: 'compare_versions', file: CLIP, compareFile: CLIP_B, columns: 3 }, /固定两列/],
    [{ mode: 'contact_sheet', file: CLIP, compareFile: CLIP_B }, /不接受对比源/],
    [{ images: [] }, /images 必须是非空字符串数组/],
    [{ file: CLIP, tileWidth: 1920, count: 12, columns: 12 }, /超过单边上限/],
  ];
  await assert.rejects(() => reviewFrames({ file: CLIP }), /缺参数 out/, '没给 out 要报错');
  for (const [patch, re] of cases) {
    await assert.rejects(() => reviewFrames(Object.assign({}, base, patch)), re,
      '这组参数应报错：' + JSON.stringify(patch));
  }
});

test('负例：来源文件不可用 / cue 表没有切点 / demoDir 越界', async () => {
  await assert.rejects(
    () => reviewFrames({ mode: 'contact_sheet', file: path.join(FIX, 'nope.mp4'), out: tmpOut('x1.png') }),
    /不存在或读不到/,
  );
  await assert.rejects(
    () => reviewFrames({ mode: 'contact_sheet', file: RED, out: tmpOut('x2.png') }),
    /读不出时长/,
  );
  await assert.rejects(
    () => reviewFrames({ mode: 'contact_sheet', images: [path.join(FIX, 'nope.png')], out: tmpOut('x3.png') }),
    /不存在或读不到/,
  );
  const noCuts = path.join(FIX, 'no-cuts.json');
  fs.writeFileSync(noCuts, JSON.stringify([{ type: 'cue', frame: 1 }]));
  await assert.rejects(
    () => reviewFrames({ mode: 'contact_sheet', file: CLIP, cueFile: noCuts, out: tmpOut('x4.png') }),
    /没有可用的 cut/,
  );
  // demoDir 不在 root 内：这条在起 Chrome 之前就该拒，所以不依赖浏览器
  await assert.rejects(
    () => reviewFrames({ mode: 'contact_sheet', demoDir: path.join(TMP, 'fix'), root: path.join(TMP, 'out'), out: tmpOut('x5.png') }),
    /不在站点根/,
  );
});

// ---------------------------------------------------------------- 残留
test('不留中间文件：临时目录与输出目录都干净', async () => {
  const before = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('review-frames-')).length;
  const outDir = path.join(TMP, 'clean');
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, 'sheet.png');
  await reviewFrames({ mode: 'contact_sheet', file: CLIP, times: [0.2, 0.7], out, tileWidth: 120 });
  const after = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('review-frames-')).length;
  assert.equal(after, before, '不该在系统临时目录留下 review-frames-* 目录');
  assert.deepEqual(fs.readdirSync(outDir), ['sheet.png'], '输出目录只该有那一张 PNG');
});

// ---------------------------------------------------------------- 页面端到端
test('demoDir 端到端：页面渲帧后进拼图', { skip: !chromePath() ? '本机没有 Chrome' : false }, async () => {
  const demo = path.join(TMP, 'demo');
  fs.mkdirSync(demo, { recursive: true });
  fs.writeFileSync(path.join(demo, 'index.html'), `
<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden}</style></head>
<body><script>
  window.DEMO = { width: 320, height: 180, fps: 30, duration: 2 };
  window.renderAt = function (t) {
    document.body.style.background = 'hsl(' + Math.round(t * 160) + ' 85% 45%)';
  };
  window.__ready = true;
</script></body></html>
`);

  const out = tmpOut('demo.png');
  const r = await reviewFrames({
    mode: 'contact_sheet', demoDir: demo, root: TMP, times: [0, 1.6], out, tileWidth: 200,
  });
  assert.equal(r.tiles.length, 2);
  assert.equal(r.source, demo);
  const png = loadRgb(out);
  const a = tileBox(r, 0, 0);
  const b = tileBox(r, 1, 0);
  assert.ok(regionDiff(png, a.x, a.y, png, b.x, b.y, r.tileWidth, r.tileHeight) > 1000,
    '两个时间点的页面颜色应不同，说明真的按 t 渲了');
  const band = bandBox(r, 0, 0);
  assert.ok(ink(png, band.x, band.y, band.w, band.h) > 40, '页面渲出的帧也要带时间码');
});
