'use strict';
// 零依赖 CDP 渲染器：Node 22 内置 WebSocket + child_process 起 Chrome，不装 puppeteer。
// 约定：
//   - 同一套 Chrome 启动参数
//   - 同一套页面契约（window.DEMO / window.renderAt / window.__ready）
//   - 同一套 seek：先 pause 全部 CSS/WAAPI 动画并设 currentTime，再 await renderAt(t)
//   - 同一套截图：Page.captureScreenshot，clip 到 W×H，optimizeForSpeed，captureBeyondViewport:false
//   - 同一套 ffmpeg 管线：image2pipe → ffv1 分段 → concat → libx264

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { dataDir, chromePath } = require('./paths.js');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.wasm': 'application/wasm', '.glsl': 'text/plain', '.frag': 'text/plain', '.vert': 'text/plain',
  '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream', '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.mp4': 'video/mp4', '.wav': 'audio/wav',
  '.ktx2': 'image/ktx2', '.obj': 'text/plain', '.mtl': 'text/plain', '.fbx': 'application/octet-stream',
  '.usdz': 'model/vnd.usdz+zip', '.drc': 'application/octet-stream', '.basis': 'application/octet-stream',
  '.dds': 'application/octet-stream', '.tga': 'image/x-tga', '.cube': 'text/plain',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.webm': 'video/webm', '.mov': 'video/quicktime', '.vtt': 'text/vtt',
};

const GPU_ARGS = process.env.MG_GPU_ARGS ? process.env.MG_GPU_ARGS.split(' ').filter(Boolean)
  : process.platform === 'darwin' ? ['--use-angle=metal']
  : ['--use-gl=angle', '--use-angle=gl-egl', '--no-sandbox', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'];

const CHROME_ARGS = [...GPU_ARGS, '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu',
  '--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb',
  '--disable-background-timer-throttling', '--disable-gpu-vsync', '--disable-frame-rate-limit',
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--mute-audio'];

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Set();
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.id !== undefined) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message + (msg.error.data ? ': ' + msg.error.data : '')));
        else p.resolve(msg.result);
        return;
      }
      for (const fn of this.listeners) { try { fn(msg); } catch (e) { /* 监听器不该影响主流程 */ } }
    });
    ws.addEventListener('close', () => {
      for (const p of this.pending.values()) p.reject(new Error('CDP 连接已关闭'));
      this.pending.clear();
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  once(predicate, timeoutMs) {
    return new Promise((resolve, reject) => {
      let off;
      const to = setTimeout(() => { if (off) off(); reject(new Error('等待 CDP 事件超时')); }, timeoutMs);
      off = this.on((msg) => { if (predicate(msg)) { clearTimeout(to); off(); resolve(msg); } });
    });
  }
}

async function launchChrome() {
  const exe = chromePath();
  if (!exe) throw new Error('找不到 Chrome；用环境变量 MG_CHROME 指定可执行文件路径');
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-chrome-'));
  const args = ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + userDataDir,
    '--no-first-run', '--no-default-browser-check', ...CHROME_ARGS, 'about:blank'];
  const proc = spawn(exe, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const to = setTimeout(() => reject(new Error('Chrome 60 秒内没有给出 DevTools 地址')), 60000);
    proc.stderr.on('data', (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(to); resolve(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(to); reject(new Error('Chrome 提前退出（' + code + '）：' + buf.slice(-2000))); });
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', () => rej(new Error('连不上 Chrome 的 DevTools 端口')), { once: true });
  });
  const cdp = new CDP(ws);
  return {
    cdp,
    close: async () => {
      try { await cdp.send('Browser.close'); } catch (e) { /* 已经关了 */ }
      try { proc.kill(); } catch (e) { /* 已经退了 */ }
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (e) { /* 留着也行 */ }
    },
  };
}

function startServer(root, opts = {}) {
  const coop = !!opts.coop;
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      try {
        const u = new URL(req.url, 'http://x');
        let p = path.join(root, decodeURIComponent(u.pathname));
        const rel = path.relative(root, p);
        if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) { res.writeHead(403); return res.end(); }
        if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
        if (!fs.existsSync(p)) { res.writeHead(404); return res.end('404 ' + u.pathname); }
        const st = fs.statSync(p);
        const total = st.size;
        const headers = {
          'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store',
          'Accept-Ranges': 'bytes',
        };
        if (coop) {
          headers['Cross-Origin-Opener-Policy'] = 'same-origin';
          headers['Cross-Origin-Embedder-Policy'] = 'require-corp';
          headers['Cross-Origin-Resource-Policy'] = 'same-origin';
        }
        const range = req.headers.range;
        if (range && /^bytes=/i.test(range)) {
          const m = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
          if (!m || (!m[1] && !m[2])) {
            res.writeHead(416, Object.assign({}, headers, { 'Content-Range': 'bytes */' + total }));
            return res.end();
          }
          let start, end;
          if (!m[1]) {
            const suffix = Number(m[2]);
            start = Math.max(0, total - suffix);
            end = total - 1;
          } else {
            start = Number(m[1]);
            end = m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
          }
          if (start >= total || start > end || total === 0) {
            res.writeHead(416, Object.assign({}, headers, { 'Content-Range': 'bytes */' + total }));
            return res.end();
          }
          res.writeHead(206, Object.assign({}, headers, {
            'Content-Range': 'bytes ' + start + '-' + end + '/' + total,
            'Content-Length': String(end - start + 1),
          }));
          if (req.method === 'HEAD') return res.end();
          return fs.createReadStream(p, { start, end }).pipe(res);
        }
        headers['Content-Length'] = String(total);
        res.writeHead(200, headers);
        if (req.method === 'HEAD') return res.end();
        fs.createReadStream(p).pipe(res);
      } catch (e) { res.writeHead(500); res.end(String(e)); }
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

async function evaluate(page, expression) {
  const r = await page.S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) {
    const d = r.exceptionDetails;
    throw new Error((d.exception && d.exception.description) || d.text || '页面求值失败');
  }
  return r.result.value;
}

async function waitFor(page, expression, timeoutMs, intervalMs) {
  const t0 = Date.now();
  for (;;) {
    const r = await page.S('Runtime.evaluate', { expression, returnByValue: true });
    if (r.result && r.result.value === true) return;
    if (Date.now() - t0 > timeoutMs) throw new Error('等待超时：' + expression);
    await new Promise((res) => setTimeout(res, intervalMs));
  }
}

async function openPage(cdp, url, w, h, scale, logPrefix, logs) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const off = cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.consoleAPICalled') {
      const type = msg.params.type;
      if (type === 'error' || type === 'warn' || process.env.VERBOSE) {
        const text = (msg.params.args || [])
          .map((a) => (a.value !== undefined ? String(a.value) : (a.description || ''))).join(' ');
        logs.push(logPrefix + '[page ' + type + '] ' + text);
      }
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails || {};
      logs.push(logPrefix + '[page error] ' + ((d.exception && d.exception.description) || d.text || 'unknown'));
    } else if (msg.method === 'Network.loadingFailed') {
      logs.push(logPrefix + '[request failed] ' + (msg.params.errorText || ''));
    }
  });
  await S('Page.enable');
  await S('Runtime.enable');
  await S('Network.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false });
  const loaded = cdp.once((m) => m.sessionId === sessionId && m.method === 'Page.loadEventFired', 180000);
  const nav = await S('Page.navigate', { url });
  if (nav.errorText) { off(); throw new Error('导航失败：' + nav.errorText + '（' + url + '）'); }
  await loaded;
  await waitFor({ S }, 'window.__ready === true', 300000, 100);
  await evaluate({ S }, 'document.fonts && document.fonts.ready');
  return {
    S,
    close: async () => { off(); try { await cdp.send('Target.closeTarget', { targetId }); } catch (e) { /* 已关 */ } },
  };
}

async function seek(page, t) {
  await evaluate(page, '(async (t) => {'
    + 'for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = t * 1000; } catch (e) {} }'
    + 'if (typeof window.renderAt === "function") await window.renderAt(t);'
    + '})(' + JSON.stringify(t) + ')');
}

async function shot(page, w, h) {
  const r = await page.S('Page.captureScreenshot', {
    format: 'png',
    clip: { x: 0, y: 0, width: w, height: h, scale: 1 },
    optimizeForSpeed: true,
    captureBeyondViewport: false,
  });
  return Buffer.from(r.data, 'base64');
}

function ffmpeg(args, overwrite = true) {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', overwrite ? '-y' : '-n', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => p.on('close', (c) => (c === 0 ? res() : rej(new Error('ffmpeg exit ' + c)))));
  return { p, done };
}

// 每写一帧都挂 error 监听器而不摘会累积成 MaxListenersExceededWarning，所以写完就摘。
function writeAsync(stream, buf) {
  return new Promise((res, rej) => {
    const onErr = (e) => { stream.off('drain', onDrain); rej(e); };
    const onDrain = () => { stream.off('error', onErr); res(); };
    stream.once('error', onErr);
    if (stream.write(buf)) { stream.off('error', onErr); res(); }
    else stream.once('drain', onDrain);
  });
}

function resolveUrl(root, demoDir, page, query) {
  const rel = path.relative(root, demoDir);
  if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw new Error('片子目录 ' + demoDir + ' 不在站点根 ' + root + ' 内；请传 root');
  return rel;
}

async function probe(cdp, url, logs) {
  const page = await openPage(cdp, url, 1920, 1080, 1, '', logs);
  const cfg = await evaluate(page, 'window.DEMO || {}');
  await page.close();
  return cfg || {};
}

async function renderStills(o) {
  const demoDir = path.resolve(o.demoDir);
  const root = path.resolve(o.root || demoDir);
  const rel = resolveUrl(root, demoDir);
  const logs = [];
  const srv = await startServer(root, { coop: !!o.coop });
  const port = srv.address().port;
  const url = 'http://127.0.0.1:' + port + '/' + (rel ? rel + '/' : '') + (o.page || 'index.html') + (o.query ? '?' + o.query : '');
  const br = await launchChrome();
  try {
    const cfg = await probe(br.cdp, url, logs);
    const W = +(o.width || cfg.width || 1920);
    const H = +(o.height || cfg.height || 1080);
    const scale = +(o.scale || 1);
    const page = await openPage(br.cdp, url, W, H, scale, '', logs);
    const outDir = o.outDir ? path.resolve(o.outDir) : path.join(demoDir, 'out', 'stills');
    fs.mkdirSync(outDir, { recursive: true });
    const files = [];
    for (const t of o.times) {
      await seek(page, t);
      const buf = await shot(page, W, H);
      const base = 't' + t.toFixed(2).padStart(5, '0');
      let f = path.join(outDir, base + '.png');
      if (files.includes(f)) f = path.join(outDir, base + '-' + files.length + '.png');
      fs.writeFileSync(f, buf);
      files.push(f);
    }
    await page.close();
    return { files, width: W, height: H, fps: +(cfg.fps || 30), duration: +(cfg.duration || 10), logs };
  } finally {
    await br.close();
    srv.close();
  }
}

async function renderPreview(o) {
  if (!o.demoDir) throw new Error('缺参数 demoDir');
  const from = o.from ?? 0;
  if (!Number.isFinite(from) || from < 0 || (o.to != null && (!Number.isFinite(o.to) || o.to <= from))) throw new Error('预览区间无效');
  if (o.fps != null && (!Number.isFinite(o.fps) || o.fps <= 0)) throw new Error('fps 必须为正数');
  for (const n of [o.width,o.height]) if (n != null && (!Number.isInteger(n) || n < 2 || n % 2)) throw new Error('预览宽高须为正偶数');
  if (o.scale != null && (!(o.scale > 0) || !Number.isFinite(o.scale) || o.width != null || o.height != null)) throw new Error('scale 需为正数且不能与宽高混用');
  const demoDir = path.resolve(o.demoDir);
  const out = path.resolve(o.out || path.join(demoDir,'out','preview.mp4'));
  if (path.extname(out).toLowerCase() !== '.mp4' || path.basename(out).toLowerCase() === 'video.mp4' || fs.existsSync(out)) throw new Error('预览请指定未占用的独立 MP4 路径，不能覆盖成片或已有文件');
  if (o.audio && !o.noaudio && !fs.existsSync(o.audio)) throw new Error('预览音轨不存在');
  return renderRange({demoDir, root:o.root || demoDir, page:o.page, query:o.query, coop:o.coop,
    from, to:o.to, fps:o.fps, audio:o.audio, noaudio:o.noaudio, out}, {width:o.width,height:o.height,scale:o.scale});
}

async function renderRange(o, preview = null) {
  const demoDir = path.resolve(o.demoDir);
  const root = path.resolve(o.root || demoDir);
  const rel = resolveUrl(root, demoDir);
  const logs = [];
  const srv = await startServer(root, { coop: !!o.coop });
  const port = srv.address().port;
  const url = 'http://127.0.0.1:' + port + '/' + (rel ? rel + '/' : '') + (o.page || 'index.html') + (o.query ? '?' + o.query : '');
  const br = await launchChrome();
  const extra = [];
  try {
    const cfg = await probe(br.cdp, url, logs);
    const W = +(o.width || cfg.width || 1920);
    const H = +(o.height || cfg.height || 1080);
    const FPS = +(o.fps || cfg.fps || 30);
    const DUR = +(o.duration || cfg.duration || 10);
    const MB = Math.max(1, +(o.mb || (cfg.motionBlur && cfg.motionBlur.samples) || 1));
    const SHUTTER = o.shutter !== undefined ? +o.shutter : ((cfg.motionBlur && cfg.motionBlur.shutter) ?? 0.5);
    const scale = +(o.scale || 1);
    const supersample = Math.max(1, +(o.supersample || 1));
    const renderScale = scale * supersample;
    const bitDepth = o.bitDepth !== undefined ? Number(o.bitDepth) : 8;
    if (bitDepth !== 8 && bitDepth !== 10) throw new Error('bitDepth 只支持 8 或 10，收到：' + o.bitDepth);
    const totalFrames = Math.round(DUR * FPS);
    const start = preview ? o.from : 0;
    const end = o.to ?? DUR;
    if (preview && (end > DUR || start >= DUR)) throw new Error('预览区间超出页面时长');
    const f0 = preview ? 0 : Math.round(+(o.from || 0) * FPS);
    const f1 = preview ? Math.ceil((end-start) * FPS - 1e-8) : Math.min(totalFrames, Math.round(+end * FPS));
    // 预览只在缩放输出时改尺寸，保留正式页面的视口、像素密度与时间基准。
    let outW = Math.round(W * scale), outH = Math.round(H * scale);
    if (preview) {
      const factor = preview.width ? preview.width/W : preview.height ? preview.height/H : preview.scale ?? 0.5;
      outW = Math.max(2, Math.round(W*factor/2)*2);
      outH = Math.max(2, Math.round(H*factor/2)*2);
      if (preview.height && outH !== preview.height) throw new Error('预览宽高需保持原页面比例，也可只传一边');
      fs.mkdirSync(path.dirname(o.out),{recursive:true});
    }
    if (f1 <= f0) throw new Error('from/to 区间为空：f0=' + f0 + ' f1=' + f1);
    const WORKERS = Math.max(1, Math.min(+(o.workers || 1), f1 - f0));
    const tmpBase = o.tmpDir ? path.resolve(o.tmpDir) : path.join(dataDir(), 'tmp');
    fs.mkdirSync(tmpBase, { recursive: true });
    const tmp = fs.mkdtempSync(path.join(tmpBase, 'render-'));
    const out = path.resolve(o.out || path.join(demoDir, 'out', 'video.mp4'));

    const chunk = Math.ceil((f1 - f0) / WORKERS);
    const segs = [];
    await Promise.all(Array.from({ length: WORKERS }, async (_, w) => {
      const a = f0 + w * chunk;
      const b = Math.min(f1, a + chunk);
      if (a >= b) return;
      const seg = path.join(tmp, 'seg' + String(w).padStart(2, '0') + '.mkv');
      segs[w] = seg;
      // 一个 worker 一个浏览器：同一个浏览器里的多个页面共享合成器，不并行。
      const b2 = w === 0 ? br : await launchChrome();
      if (w) extra.push(b2);
      const page = await openPage(b2.cdp, url, W, H, renderScale, '[w' + w + '] ', logs);
      const vf = MB > 1
        ? 'tmix=frames=' + MB + ",select='eq(mod(n\\," + MB + ')\\,' + (MB - 1) + ")',setpts=N/(" + FPS + '*TB)'
        : 'null';
      const ff = ffmpeg(['-f', 'image2pipe', '-framerate', String(FPS * MB), '-c:v', 'png', '-i', '-',
        '-vf', vf, '-r', String(FPS), '-c:v', 'ffv1', '-level', '3', '-threads', '2', '-pix_fmt', 'bgr0', seg]);
      for (let f = a; f < b; f++) {
        for (let s = 0; s < MB; s++) {
          const t = MB > 1 ? Math.max(0, start + (f + SHUTTER * ((s + 0.5) / MB - 0.5)) / FPS) : start + f / FPS;
          await seek(page, t);
          await writeAsync(ff.p.stdin, await shot(page, W, H));
        }
      }
      ff.p.stdin.end();
      await ff.done;
      await page.close();
    }));

    const list = path.join(tmp, 'list.txt');
    fs.writeFileSync(list, segs.filter(Boolean).map((s) => "file '" + s + "'").join('\n'));
    const audio = o.audio ? path.resolve(o.audio)
      : (fs.existsSync(path.join(demoDir, 'out', 'audio.wav')) ? path.join(demoDir, 'out', 'audio.wav') : null);
    const enc = ['-f', 'concat', '-safe', '0', '-i', list];
    const withAudio = !!(audio && !o.noaudio);
    if (withAudio) {
      if (preview) enc.push('-ss', String(start), '-t', String(end-start));
      enc.push('-i', audio);
    }
    enc.push('-map', '0:v:0');
    if (withAudio) {
      // 极短预览仅靠 -shortest 可能让 apad 多编码几百毫秒的静音。
      const af = preview ? 'apad,atrim=duration=' + (f1-f0)/FPS : 'apad';
      enc.push('-map', '1:a:0', '-af', af, '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-shortest');
    }
    const pixFmt = bitDepth === 10 ? 'yuv420p10le' : 'yuv420p';
    const profile = bitDepth === 10 ? 'high10' : 'high';
    const scalePrefix = preview || supersample > 1 ? ('scale=' + outW + ':' + outH + ':') : 'scale=';
    enc.push('-vf', scalePrefix + 'out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int,format=' + pixFmt,
      '-c:v', 'libx264', '-threads', '4', '-preset', 'slow', '-crf', String(o.crf || 14), '-profile:v', profile,
      '-x264-params', 'aq-mode=3', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-color_range', 'tv', '-r', String(FPS), '-movflags', '+faststart', out);
    await ffmpeg(enc, !preview).done;
    fs.rmSync(tmp, { recursive: true, force: true });
    return { out, frames: f1 - f0, width: outW, height: outH, fps: FPS, supersample, bitDepth, pixFmt, withAudio, logs,
      ...(preview ? {from:start, to:end, duration:f1/FPS, viewport:{width:W,height:H}} : {}) };
  } finally {
    for (const b of extra) await b.close().catch(() => {});
    await br.close();
    srv.close();
  }
}

module.exports = { renderStills, renderRange, renderPreview };
