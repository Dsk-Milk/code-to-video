'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {renderPreview}=require('../lib/cdp-render');
const {probe,audioMono}=require('../lib/verify-film');
const demoDir=fs.mkdtempSync(path.resolve('.preview-'));
const audio=path.join(demoDir,'score.wav');
const ff=(...args)=>execFileSync('ffmpeg',['-v','error','-nostdin',...args]);
before(()=>{
  // 只有原视口 + 正确查询串 + 原片中点之后才会变绿。改视口、从零计时都会变红。
  fs.writeFileSync(path.join(demoDir,'scene.html'),
    '<body><script>window.DEMO={width:640,height:360,duration:2,fps:30};window.renderAt=t=>document.body.style.background=innerWidth===640 && innerHeight===360 && location.search==="?check=1" && t>=1.04 ? "#00ff00":"#ff0000";window.__ready=true;</script>');
  ff('-f','lavfi','-i','sine=f=330:d=1:r=48000[a];sine=f=880:d=1:r=48000[b];[a][b]concat=n=2:v=0:a=1','-ac','2',audio);
});
after(()=>fs.rmSync(demoDir,{recursive:true,force:true}));
const args={demoDir,root:demoDir,page:'scene.html',query:'check=1',from:1.04,to:1.64,fps:10};
test('预览保留原构图、精确起点与对应的完整配乐片段', {timeout:60000},async()=>{
  const r=await renderPreview({...args,width:320,height:180,audio});
  const data=probe(r.out), video=data.streams.find(s=>s.codec_type==='video');
  assert.deepEqual([video.width,video.height,Number(video.nb_frames),video.avg_frame_rate],[320,180,6,'10/1']);
  const pix=ff('-i',r.out,'-frames:v','1','-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-');
  assert.ok(pix[1]>200 && pix[0]<50, '应为绿色，实际 '+pix.toString('hex'));
  const x=audioMono(r.out,48000);
  let crossings=0;
  for(let i=2400;i<26400;i++) if(x[i]<0 && x[i+1]>=0) crossings++;
  assert.ok(Math.abs(crossings*2-880)<5, '第二段应为 880 Hz，实际 '+crossings*2);
  assert.ok(Math.abs(Number(data.streams.find(s=>s.codec_type==='audio').duration)-0.6)<0.03);
  assert.equal(path.basename(r.out),'preview.mp4');
});
test('仅指定高度自动保持比例，静音预览不带音频流', {timeout:60000},async()=>{
  const r=await renderPreview({...args,height:90,noaudio:true,audio,out:path.join(demoDir,'mute.mp4')});
  assert.deepEqual([r.width,r.height,r.withAudio],[160,90,false]);
  assert.equal(probe(r.out).streams.length,1);
});
test('不覆盖成片和已有文件，拒绝时间倒置、非法尺寸与改变长宽比', {timeout:60000},async()=>{
  const out=path.join(demoDir,'master.mp4');
  fs.writeFileSync(out,'original');
  for(const p of [{out},{out:path.join(demoDir,'video.mp4')},{from:2,to:1},{width:101},{width:80,scale:0.5},{fps:0}]) await assert.rejects(renderPreview({...args,...p}));
  assert.equal(fs.readFileSync(out,'utf8'),'original');
  await assert.rejects(renderPreview({...args,out:path.join(demoDir,'bad.mp4'),width:100,height:100}),/比例/);
});
