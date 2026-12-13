'use strict';
// 包根与数据目录。包根用 __dirname 自推，不依赖 cwd（实测宿主给的 cwd 是用户主目录）。
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

const PKG_ROOT = path.resolve(__dirname, '..');
const SKILL_DIR = path.join(PKG_ROOT, 'skills', 'code-to-video');
const SKILLS_DIR = path.join(PKG_ROOT, 'skills');
const SHARED_DIR = path.join(PKG_ROOT, 'shared');

function dataDir() {
  if (process.env.MG_STYLES_DATA_DIR) return process.env.MG_STYLES_DATA_DIR;
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'mg-styles-15');
  }
  return path.join(os.homedir(), '.cache', 'mg-styles-15');
}

function chromePath() {
  const fromEnv = process.env.MG_CHROME;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  let cands;
  if (process.platform === 'darwin') {
    cands = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    ];
  } else if (process.platform === 'win32') {
    cands = [
      path.join(process.env.PROGRAMFILES || '', 'Google/Chrome/Application/chrome.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] || '', 'Google/Chrome/Application/chrome.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
    ];
  } else {
    cands = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  }
  for (const p of cands) if (p && fs.existsSync(p)) return p;
  return null;
}

module.exports = { PKG_ROOT, SKILL_DIR, SKILLS_DIR, SHARED_DIR, dataDir, chromePath };
