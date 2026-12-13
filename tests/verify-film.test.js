'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { verifyFilm } = require('../lib/verify-film');
const { cueValidate } = require('../lib/cue-validate');

// 独立基准：25 fps，前一秒黑、后一秒白，正好在第 25 帧切换。
const dir = fs.mkdtempSync(path.resolve('.film-test-'));
const file = path.join(dir, 'av.mp4');
const silent = path.join(dir, 'video.mp4');
const cueFile = path.join(dir, 'cues.json');
const good = [{ id: 'a', type: 'cut', frame: 25, t: 1 }];
const cue = (rows) => fs.writeFileSync(cueFile, JSON.stringify({ cues: rows }));
const ff = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-nostdin', ...args]);
before(() => {
  ff('-f','lavfi','-i','color=black:s=320x180:r=25:d=1[dark];color=white:s=320x180:r=25:d=1[light];[dark][light]concat=n=2:v=1:a=0',
    '-f','lavfi','-i','sine=frequency=440:duration=2:sample_rate=48000','-ac','2','-c:a','aac','-pix_fmt','yuv420p','-c:v','libx264', file);
  ff('-i', file, '-an','-c:v','copy',silent);
});
after(() => fs.rmSync(dir,{ recursive:true,force:true }));

test('真实规格、静止镜头和有意黑场可通过', async () => {
  cue(good);
  const r = await verifyFilm({file,cueFile,expect:{width:320,height:180,frames:50,duration:2,fps:25}});
  assert.equal(r.ok, true, JSON.stringify(r.hard.filter(h=>!h.ok)));
  assert.equal(r.facts.picture.decodedFrames, 50);
  assert.equal((await verifyFilm({file:silent,expect:{audio:false}})).ok, true);
});
for (const [name,expect] of Object.entries({width:{width:319},height:{height:179},audio:{audio:false},duration:{duration:1.8},frames:{frames:49},loudness:{loudness:-4},peak:{truePeakMax:-60}})) {
  test('错误声明应失败 ' + name, async () => assert.equal((await verifyFilm({file,expect})).ok,false));
}
test('要求音轨但文件中没有', async () => assert.equal((await verifyFilm({file:silent})).ok,false));
test('音轨提前结束时，即使容器时长正确也不通过', async () => {
  const short = path.join(dir,'short.mp4');
  ff('-i',silent,'-t','0.5','-i',file,'-map','0:v','-map','1:a','-c','copy',short);
  assert.equal((await verifyFilm({file:short,expect:{duration:2}})).ok,false);
});
test('两种工具拒绝同一批错表，包括非切点和没有跳变的伪切点', async () => {
  for(const rows of [[{frame:50,type:'hold'}],[{frame:2.5}], [{frame:'25',type:'cut'}], [...good,{frame:32,id:'a'}], [{frame:25,t:0.1}], [{type:'cut',frame:5}]]) {
    cue(rows);
    assert.equal(cueValidate({cueFile,fps:25,frames:50,videoFile:file}).ok,false,JSON.stringify(rows));
    assert.equal((await verifyFilm({cueFile,file})).ok,false,JSON.stringify(rows));
  }
  cue([]);
  assert.equal((await verifyFilm({cueFile,file:silent,expect:{audio:false}})).ok,true);
});
test('区分未检查与通过，缺失声明的必需依据不能报通过', async () => {
  const r = await verifyFilm({file});
  assert.ok(r.unchecked.some(x=>x.id==='determinism'));
  assert.ok(r.hard.every(x=>x.status==='pass'));
  const bad = await verifyFilm({file, cueFile:path.join(dir,'absent.json')});
  assert.equal(bad.ok,false);
});
test('首帧固定、后续随机的页面不能通过默认复现检查', {timeout:90000}, async () => {
  const demoDir = path.join(dir,'demo');
  fs.mkdirSync(demoDir);
  fs.writeFileSync(path.join(demoDir,'index.html'), '<body><script>window.DEMO={width:320,height:180,fps:25,duration:2};window.renderAt=t=>document.body.style.background=t?"#"+Math.floor(0x100000+Math.random()*0xefffff).toString(16):"black";window.__ready=true;</script>');
  const r=await verifyFilm({file,demoDir});
  assert.ok(r.facts.determinismTimes?.some(t=>t>0));
  assert.equal(r.hard.find(x=>x.id==='determinism').ok,false);
});

test('同一帧数但帧率不同也不能通过 cue 的画面核对',()=>{
  cue([{type:'cut',frame:25}]);
  const r=cueValidate({cueFile,videoFile:file,fps:50,frames:50});
  assert.equal(r.ok,false);
  assert.equal(r.hard.find(h=>h.id==='picture.fps')?.status,'fail');
});
test('原始双声道削波即使降混后抵消也要失败',async()=>{
  const out=path.join(dir,'clip.mp4');
  ff('-i',silent,'-f','lavfi','-i','aevalsrc=1.3*sin(2*PI*440*t)|-1.3*sin(2*PI*440*t):s=48000:d=2','-c:v','copy','-c:a','aac',out);
  const r=await verifyFilm({file:out});
  assert.equal(r.ok,false);
  assert.equal(r.hard.find(h=>h.id==='audio.noClip').status,'fail');
});
test('一镜到底的完全静止片正常通过，静止处声明硬切则失败',async()=>{
  const out=path.join(dir,'hold.mp4');
  ff('-f','lavfi','-i','color=gray:r=25:s=320x180:d=2','-c:v','libx264',out);
  cue([]);
  assert.equal((await verifyFilm({file:out,cueFile,expect:{audio:false}})).ok,true);
  cue(good);
  assert.equal((await verifyFilm({file:out,cueFile,expect:{audio:false}})).facts.cutEvidence[0].status,'fail');
});
test('局部静止段内的弱切点不会被片中更强的运动掩盖，微小变化标为证据不足',async()=>{
  const out=path.join(dir,'local.mp4');
  ff('-f','lavfi','-i',"color=black:s=320x180:r=25:d=2,drawbox=color=white:t=fill:enable='lt(n,15)*mod(n,2)',drawbox=color=0x181818:t=fill:enable='gte(n,25)',drawbox=color=0x1A1A1A:t=fill:enable='gte(n,39)'",'-c:v','libx264','-crf','0',out);
  cue([...good,{type:'cut',frame:39}]);
  const r=await verifyFilm({file:out,cueFile,expect:{audio:false}});
  assert.deepEqual(r.facts.cutEvidence.map(e=>e.status),['pass','unchecked']);
  assert.equal(r.ok,false);
  assert.ok(r.unchecked.some(h=>h.id==='cue.declaredCutsPresent'&&h.required));
  const c=cueValidate({cueFile,videoFile:out,fps:25,frames:50});
  assert.equal(c.ok,false);
  assert.deepEqual(c.facts.cutEvidence,r.facts.cutEvidence);
});
test('确定页面多点逐字节通过，紧邻采样点的文件不得相互覆盖', {timeout:90000},async()=>{
  const demoDir=path.join(dir,'stable');
  fs.mkdirSync(demoDir);
  fs.writeFileSync(path.join(demoDir,'index.html'),'<body><script>window.DEMO={width:320,height:180,fps:25,duration:2};window.renderAt=t=>document.body.style.background=t?"white":"black";window.__ready=true;</script>');
  const r=await verifyFilm({file,demoDir,determinismMaxDiff:0});
  assert.equal(r.ok,true);
  assert.ok(r.facts.determinism.length>=5 && r.facts.determinism.every(x=>x.byteIdentical));
  const frames=await require('../lib/cdp-render').renderStills({demoDir,root:dir,times:[0,0.002]});
  assert.notEqual(frames.files[0],frames.files[1]);
  assert.notDeepEqual(fs.readFileSync(frames.files[0]),fs.readFileSync(frames.files[1]));
});
