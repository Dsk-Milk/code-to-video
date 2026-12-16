'use strict';
// 检查（并可选下载）mgaudio 缺的 CC0 VCSL 采样。采样放数据目录，包本身按只读对待。
// 默认只列出缺什么；fetch=true 才下载并构建（完整选集约 175 MB）。

const { spawn } = require('node:child_process');
const path = require('node:path');
const { PKG_ROOT, dataDir } = require('./paths.js');

function ensureSamples(o = {}) {
  const script = path.join(PKG_ROOT, 'tools', 'mg_samples.py');
  const args = [script, o.fetch ? 'fetch' : 'list'];
  if (o.keys) args.push('--keys', o.keys);
  // 只透传子进程必需的环境变量，不把整个 process.env 交给 python
  const env = { MG_STYLES_DATA_DIR: o.dataDir || dataDir() };
  for (const key of ['PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'ComSpec',
    'PYTHONIOENCODING', 'PYTHONUTF8', 'LANG', 'LC_ALL',
    'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  return new Promise((resolve, reject) => {
    const p = spawn(o.python || 'python3', args, { stdio: ['ignore', 'pipe', 'pipe'], env });
    let out = '';
    let err = '';
    const to = setTimeout(() => { p.kill(); reject(new Error('mg_samples.py 超时')); }, o.fetch ? 3600000 : 180000);
    p.stdout.on('data', (d) => { out += d.toString(); });
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('error', (e) => { clearTimeout(to); reject(e); });
    p.on('close', (code) => {
      clearTimeout(to);
      resolve({ exitCode: code, dataDir: env.MG_STYLES_DATA_DIR, fetched: !!o.fetch, stdout: out.trim(), stderr: err.trim() });
    });
  });
}

module.exports = { ensureSamples };
