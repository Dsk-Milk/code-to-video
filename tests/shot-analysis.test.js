'use strict';
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {shotAnalysis} = require('../lib/shot-analysis');
const dir = fs.mkdtempSync(path.resolve('.shot-test-'));
const file = path.join(dir,'base.mp4'), cueFile=path.join(dir,'cues.json');
function movie(name,src) {
  const out=path.join(dir,name+'.mp4');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',src,'-c:v','libx264','-pix_fmt','yuv420p',out]);
  return out;
}
before(()=>{
  movie('base','color=black:s=192x108:r=20:d=2,drawbox=x=0:y=0:w=iw:h=ih:c=white:t=fill:enable=gte(n\\,20)');
  fs.writeFileSync(cueFile,JSON.stringify([{type:'cut',frame:20,t:1}]));
});
after(()=>fs.rmSync(dir,{recursive:true,force:true}));

test('按 cue 分出两个纯色镜头，硬切不计入镜头内的运动',()=>{
  const r=shotAnalysis({file,cueFile});
  assert.equal(r.shots.length,2);
  const [a,b]=r.shots;
  assert.ok(a.luma.mean<3 && b.luma.mean>250);
  assert.equal(a.frames,20);
  assert.equal(a.motion.mean,0);
  assert.deepEqual(a.staticSpans,[{from:0,to:1}]);
  assert.ok(b.vsPrevious.rgbDifference>245);
  assert.equal(r.jumps[0].frame,20);
  assert.equal(r.jumps[0].declared,true);
  assert.equal(r.rapidLuma.length,0);
  assert.ok(!('score' in r));
});
test('同一时刻对齐 20 与 30 fps，改动仅出现在右上方',()=>{
  const compareFile=movie('corner','color=black:s=192x108:r=30:d=2,drawbox=x=0:y=0:w=iw:h=ih:c=white:t=fill:enable=gte(n\\,30),drawbox=x=138:y=0:w=48:h=30:c=red:t=fill');
  const r=shotAnalysis({file,compareFile,from:0.5,to:1.5});
  assert.equal(r.shots[0].frames,20);
  assert.equal(r.shots[0].comparison.regions[0].region,'右上');
  assert.ok(r.shots[0].comparison.regions[1].mean<1);
  assert.equal(shotAnalysis({file,compareFile:file}).shots[0].comparison.mean,0);
});
test('识别反复明暗变化并保留时间，不给出光敏安全结论',()=>{
  const flash=movie('flash','color=black:s=192x108:r=20:d=1,drawbox=c=white:t=fill:enable=mod(n\\,2)');
  const r=shotAnalysis({file:flash});
  assert.ok(r.rapidLuma.length && r.rapidLuma[0].to<=1);
  assert.ok(r.shots[0].motion.mean>240);
  assert.equal(r.shots[0].staticSpans.length,0);
});
test('指定片段保持源时间，越界、冲突、错表与不足长度的比较片均报错',()=>{
  const x=shotAnalysis({file,ranges:[{from:0.1,to:0.5},{from:1.1,to:1.3}]});
  assert.deepEqual(x.shots.map(s=>[s.from,s.frames]),[[0.1,8],[1.1,4]]);
  for(const p of [{from:1,to:1},{to:2.2},{cuts:[21,12]},{cueFile,cuts:[20]},{ranges:[]}]) assert.throws(()=>shotAnalysis({file,...p}));
  const compareFile=movie('short','color=black:s=192x108:r=20:d=1');
  assert.throws(()=>shotAnalysis({file,compareFile}),/覆盖/);
  fs.writeFileSync(cueFile,JSON.stringify([{frame:99,type:'cut'}]));
  assert.throws(()=>shotAnalysis({file,cueFile}),/cue/);
});
