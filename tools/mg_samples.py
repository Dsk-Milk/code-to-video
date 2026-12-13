#!/usr/bin/env python3
"""把 mgaudio 的采样目录重定向到数据目录（包按只读对待）。

  python3 tools/mg_samples.py path             # 打印数据目录里的 samples 路径
  python3 tools/mg_samples.py list             # 缺哪些采样（不下载）
  python3 tools/mg_samples.py fetch            # 下载并构建缺的采样
  python3 tools/mg_samples.py fetch --keys piano,harp

影片的 audio.py 里这样用：

  import sys
  sys.path.insert(0, '<包根>/tools')            # mg_samples.py 在这里
  import mg_samples
  mg_samples.use()                              # 之后 mgaudio.samples.ROOT 指向数据目录，mgaudio 可 import
  import mgaudio as mg

数据目录按优先级取：环境变量 MG_STYLES_DATA_DIR → ~/.cache/mg-styles-15
（Windows 用 %LOCALAPPDATA%\\mg-styles-15）。
"""
import argparse
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PKG_ROOT = os.path.dirname(HERE)
SKILL_AUDIO = os.path.join(PKG_ROOT, 'skills', 'code-to-video', 'scripts', 'audio')
PKG_SAMPLES = os.path.join(SKILL_AUDIO, 'samples')


def data_dir():
    env = os.environ.get('MG_STYLES_DATA_DIR')
    if env:
        return env
    if os.name == 'nt':
        base = os.environ.get('LOCALAPPDATA') or os.path.join(os.path.expanduser('~'), 'AppData', 'Local')
        return os.path.join(base, 'mg-styles-15')
    return os.path.join(os.path.expanduser('~'), '.cache', 'mg-styles-15')


SAMPLES_DIR = os.path.join(data_dir(), 'samples')


def ensure_index():
    """数据目录里要有 index.json（包里的那份是只读原件）。"""
    os.makedirs(SAMPLES_DIR, exist_ok=True)
    dst = os.path.join(SAMPLES_DIR, 'index.json')
    src = os.path.join(PKG_SAMPLES, 'index.json')
    if not os.path.exists(dst) and os.path.exists(src):
        shutil.copyfile(src, dst)
    return dst


def use():
    """把 mgaudio.samples.ROOT 指到数据目录并清掉 index 缓存。"""
    ensure_index()
    if SKILL_AUDIO not in sys.path:
        sys.path.insert(0, SKILL_AUDIO)
    import mgaudio.samples as S
    S.ROOT = SAMPLES_DIR
    S._index.cache_clear()
    return SAMPLES_DIR


def _load_fetch():
    tools = os.path.join(SKILL_AUDIO, 'tools')
    if tools not in sys.path:
        sys.path.insert(0, tools)
    import build_samples
    build_samples.ROOT = SAMPLES_DIR          # fetch_missing_samples 在 import 时读它
    import fetch_missing_samples as F
    return F


def cmd_path(_args):
    ensure_index()
    print(SAMPLES_DIR)


def cmd_list(_args):
    ensure_index()
    F = _load_fetch()
    rows = F.missing_entries()
    per = {}
    for r in rows:
        per[r[0]] = per.get(r[0], 0) + 1
    print(json.dumps({'samplesDir': SAMPLES_DIR, 'missing': len(rows), 'byInstrument': per},
                     ensure_ascii=False, indent=1))


def cmd_fetch(args):
    ensure_index()
    F = _load_fetch()
    argv = sys.argv
    sys.argv = ['fetch_missing_samples.py'] + (['--keys', args.keys] if args.keys else [])
    try:
        F.main()
    finally:
        sys.argv = argv


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('cmd', choices=['path', 'list', 'fetch'])
    ap.add_argument('--keys', default='')
    a = ap.parse_args()
    {'path': cmd_path, 'list': cmd_list, 'fetch': cmd_fetch}[a.cmd](a)


if __name__ == '__main__':
    main()
