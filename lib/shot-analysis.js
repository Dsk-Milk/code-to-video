'use strict';
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { checkCues } = require('./checks');

const seconds = {type:'number',minimum:0};
const shotSchema = {
  type:'object', required:['file'], additionalProperties:false,
  properties:{
    file:{type:'string',description:'本地视频，按首个视频流的首帧计时'},
    from:seconds, to:seconds,
    cueFile:{type:'string',description:'从 cue 表读取硬切，与 cuts、ranges 互斥'},
    cuts:{type:'array',items:{type:'integer',minimum:1},description:'严格递增的切点帧号，从 0 编号'},
    ranges:{type:'array',minItems:1,items:{type:'object',required:['from','to'],properties:{from:seconds,to:seconds},additionalProperties:false},description:'逐个分析指定秒区间 [from,to)，不与外层起止时间混用'},
    compareFile:{type:'string',description:'按相同播放时刻比较另一个版本，须覆盖分析区间'}
  }
};
const W=72, H=36, N=W*H, size=N*3;
const names=['左上','中上','右上','左中','中央','右中','左下','中下','右下'];
const round = v => Math.round(v*1e5)/1e5;
const mean = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : 0;
const makeGrid = () => new Float64Array(9);
const region = i => Math.floor(i/W/(H/3))*3+Math.floor(i%W/(W/3));
function regions(grid,count) {
  return names.map((region,i)=>({region,mean:round(grid[i]/(Math.max(1,count)*N/9*3))})).sort((a,b)=>b.mean-a.mean);
}

// 保存每一帧真实的呈现时刻。版本 B 取播放到 A 的该时刻时屏幕上已有的那帧。
function timeline(file) {
  const src = path.resolve(file);
  const info = JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries',
    'frame=best_effort_timestamp_time,duration_time:stream=avg_frame_rate,duration,width,height','-of','json',src],{maxBuffer:32*1024*1024}));
  const video=info.streams?.[0], frames=info.frames;
  if (!video || !frames?.length) throw new Error('没有可解码的视频帧');
  const [num,den] = video.avg_frame_rate.split('/').map(Number);
  const fps=num/den;
  const times=frames.map(f=>Number(f.best_effort_timestamp_time)-Number(frames[0].best_effort_timestamp_time));
  const duration=Number(video.duration) || times.at(-1)+(Number(frames.at(-1).duration_time)||1/fps);
  if (!Number.isFinite(duration) || !(duration>times.at(-1)) || times.some((v,i)=> !Number.isFinite(v)||(i>0&&v<=times[i-1]))) throw new Error('无法建立递增的呈现时间轴');
  return {src,times,duration,fps,width:video.width,height:video.height};
}
function decode(t, first, end) {
  const data=execFileSync('ffmpeg',['-v','error','-xerror','-nostdin','-i',t.src,'-map','0:v:0',
    '-vf','trim=start_frame='+first+':end_frame='+end+',scale='+W+':'+H+':flags=area',
    '-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','-'],{maxBuffer:256*1024*1024});
  if (data.length!==(end-first)*size) throw new Error('实际解码帧与呈现时间轴不一致');
  return i=>data.subarray((i-first)*size,(i+1-first)*size);
}
function lowerBound(arr,t) {
  let l=0,r=arr.length;
  while(l<r) { const m=(l+r)>>1; if(arr[m]<t-1e-6) l=m+1; else r=m; }
  return l;
}
function slices(o,t) {
  const {times,duration,fps}=t;
  if ([o.cueFile,o.ranges,o.cuts].filter(x=>x!=null).length>1 || (o.ranges && (o.from!=null || o.to!=null))) throw new Error('cueFile、cuts、ranges 只能选一种，ranges 自带时间');
  let cuts=o.cuts??[];
  if (o.cueFile!=null) {
    const cues=checkCues(o.cueFile,fps,times.length,(id,ok)=>{if(!ok)throw new Error('cue 表无效 '+id);});
    cuts=cues.declaredCuts;
  }
  if (!Array.isArray(cuts)||cuts.some((f,i)=>!Number.isInteger(f)||f<=0||f>=times.length||(i>0&&f<=cuts[i-1]))) throw new Error('切点必须为递增的片内正整数帧号');
  const ranges=o.ranges??[{from:o.from??0,to:o.to??duration}];
  if(!Array.isArray(ranges)||!ranges.length) throw new Error('ranges 不能为空');
  const shots=[];
  for(const {from,to} of ranges) {
    if (!Number.isFinite(from)||!Number.isFinite(to)||from<0||from>=to||to>duration+1e-6) throw new Error('分析区间超出视频或为空');
    const a=lowerBound(times,from), b=lowerBound(times,to);
    if(a>=b) throw new Error('区间内没有帧');
    const bounds=[a,...cuts.filter(f=>f>a&&f<b),b];
    for(let j=1;j<bounds.length;j++) shots.push({a:bounds[j-1],b:bounds[j],end:j===bounds.length-1?to:times[bounds[j]]});
  }
  return {shots,cuts:new Set(cuts)};
}
function difference(x,y,grid) {
  let sum=0;
  for(let i=0;i<size;i+=3) {
    const d=Math.abs(x[i]-y[i])+Math.abs(x[i+1]-y[i+1])+Math.abs(x[i+2]-y[i+2]);
    sum+=d;
    if(grid) grid[region(i/3)]+=d;
  }
  return sum/size;
}
// 仅定位值得细看的变化。频繁亮度反转按全画面均值计，可能漏掉小面积闪烁。
function locate(samples,cuts,jumps,rapidLuma) {
  let sign=0;
  const changes=[];
  for(let i=1;i<samples.length;i++) {
    const s=samples[i], before=samples[i-1];
    const neighbors=samples.slice(Math.max(1,i-5),i).concat(samples.slice(i+1,i+6)).map(x=>x.delta).sort((a,b)=>a-b);
    const threshold=Math.max(8,3*(neighbors[Math.floor(neighbors.length/2)]||0));
    if(s.delta>=threshold) jumps.push({frame:s.frame,time:round(s.time),delta:round(s.delta),threshold:round(threshold),declared:cuts.has(s.frame)});
    const d=s.luma-before.luma;
    if(Math.abs(d)<20 || sign===Math.sign(d)) continue;
    sign=Math.sign(d);
    changes.push(before.time);
    if(changes.length>6) changes.shift();
    if(changes.length===6 && s.time-changes[0]<=1+1e-6) {
      const last=rapidLuma.at(-1);
      if(last && last.to>=changes[0] && last.from<=changes[0]) last.to=round(s.end);
      else rapidLuma.push({from:round(changes[0]),to:round(s.end)});
    }
  }
}
function shotAnalysis(o) {
  const t=timeline(o.file), {times}=t;
  const plan=slices(o,t);
  const start=Math.min(...plan.shots.map(s=>s.a)), end=Math.max(...plan.shots.map(s=>s.b));
  const frame=decode(t,start,end);
  let other=null, ref=null;
  if(o.compareFile!=null) {
    other=timeline(o.compareFile);
    if(other.duration+1e-6<Math.max(...plan.shots.map(s=>s.end))) throw new Error('比较片没有覆盖分析区间');
    ref=decode(other,Math.max(0,lowerBound(other.times,times[start])-1),lowerBound(other.times,times[end-1]+0.000003));
  }
  const jumps=[], rapidLuma=[], shots=[];
  let previous=null, run=[];
  for(const {a,b,end:stop} of plan.shots) {
    if(run.length && run.at(-1).frame!==a-1) { locate(run,plan.cuts,jumps,rapidLuma); run=[]; }
    const count=b-a, avg=new Float64Array(size), lumaBins=Array(8).fill(0), colors=new Map();
    const motionGrid=makeGrid(), compareGrid=makeGrid(), staticSpans=[], motion=[];
    let sumY=0,compareSum=0,peak=0,peakFrame=null,quiet=null;
    function closeStill(to) {
      if(quiet!=null && to-quiet>=0.4-1e-6) staticSpans.push({from:round(quiet),to:round(to)});
      quiet=null;
    }
    for(let i=a;i<b;i++) {
      const pixels=frame(i);
      let ySum=0;
      for(let k=0;k<size;k+=3) {
        const r=pixels[k],g=pixels[k+1],blue=pixels[k+2];
        const y=0.2126*r+0.7152*g+0.0722*blue;
        ySum+=y;
        lumaBins[Math.floor(y/32)]++;
        const key=(r>>5)*64+(g>>5)*8+(blue>>5);
        colors.set(key,1+(colors.get(key)||0));
        avg[k]+=r/count; avg[k+1]+=g/count; avg[k+2]+=blue/count;
      }
      sumY+=ySum;
      const delta=run.length?difference(pixels,frame(i-1),i>a?motionGrid:null):0;
      run.push({frame:i,time:times[i],end:i===b-1?stop:times[i+1],luma:ySum/N,delta});
      if(i>a) {
        motion.push(delta);
        if(delta<1) quiet??=times[i-1]; else closeStill(times[i]);
        if(delta>peak) {peak=delta;peakFrame=i;}
      }
      if(ref) {
        const idx=lowerBound(other.times,times[i]+0.000002)-1;
        compareSum+=difference(pixels,ref(idx),compareGrid);
      }
    }
    closeStill(stop);
    const topColors=[...colors].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([key,n])=>({
      rgbCenter:[key>>6,(key>>3)&7,key&7].map(v=>v*32+16),share:round(n/(N*count))}));
    const shot={from:round(times[a]),to:round(stop),firstFrame:a,frames:count,
      luma:{mean:round(sumY/(N*count)),distribution:lumaBins.map(n=>round(n/(N*count)))},topColors,
      motion:{mean:round(mean(motion)),max:round(peak),peakFrame,regions:regions(motionGrid,count-1)},staticSpans,
      vsPrevious:previous?{rgbDifference:round(difference(avg,previous))}:null};
    if(ref) shot.comparison={mean:round(compareSum/count),regions:regions(compareGrid,count)};
    shots.push(shot);
    previous=avg;
  }
  locate(run,plan.cuts,jumps,rapidLuma);
  return {fps:t.fps,duration:t.duration,shots,jumps,rapidLuma,
    method:'首帧为零，时间单位秒，按呈现时间对齐。72×36 RGB 缩图，亮度用 709 系数加权，0–255 等宽 8 桶，颜色取最常见的 6 个量化桶中心。运动为相邻帧 RGB 平均绝对差，静止为差值 <1 持续至少 0.4 秒，跳变为 ≥8 且 ≥相邻各五帧差值中位数的三倍。区域为九宫格，镜头间比较平均图。',
    boundary:'一秒内至少六次交替的全画面均值变化（每次 ≥20）提示复看。细节、局部频闪和光敏安全需另查。画面差异包含运动、光照与压缩变化，不评定审美。'};
}
module.exports={shotAnalysis,shotSchema};
