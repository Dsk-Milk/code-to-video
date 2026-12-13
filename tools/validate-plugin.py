#!/usr/bin/env python3
"""MiniMax Plugin V1 合规校验：路径规则、体量上限、manifest / MCP / Skill 形状。

用法：python3 tools/validate-plugin.py [包根]   （默认当前目录）
退出码：0 = 通过，1 = 有错误。
"""
import json
import os
import re
import sys

LIMITS = {
    "entries": 2048, "files": 1024,
    "file_bytes": 16 * 1024 * 1024, "total_bytes": 64 * 1024 * 1024,
    "path_bytes": 512, "seg_bytes": 128, "segments": 16,
}
SEG_RE = re.compile(r"^[A-Za-z0-9._-]+$")
NAME_RE = re.compile(r"^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+")
CATEGORIES = {
    "Office", "Studio", "Design & Sites", "Code", "Business", "Sales",
    "Productivity", "Science & Healthcare", "Education", "Other",
}
RESERVED = {"CON", "PRN", "AUX", "NUL"} | {"COM%d" % i for i in range(1, 10)} | {"LPT%d" % i for i in range(1, 10)}
IMG_EXT = {".png", ".jpg", ".jpeg", ".webp"}

errors = []


def err(msg):
    errors.append(msg)


root = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
entries = files = total = 0
seen = {}

for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
    dirnames[:] = [d for d in dirnames if d != ".git"]
    for name in dirnames + filenames:
        full = os.path.join(dirpath, name)
        rel = os.path.relpath(full, root).replace(os.sep, "/")
        entries += 1
        if os.path.islink(full):
            err("符号链接: " + rel)
            continue
        if os.path.isfile(full):
            files += 1
            size = os.path.getsize(full)
            total += size
            if size > LIMITS["file_bytes"]:
                err("单文件超过 16 MiB: %s (%d B)" % (rel, size))
        elif not os.path.isdir(full):
            err("非常规条目: " + rel)
        if len(rel.encode("ascii", "replace")) > LIMITS["path_bytes"]:
            err("路径超过 512 字节: " + rel)
        segs = rel.split("/")
        if len(segs) > LIMITS["segments"]:
            err("路径超过 16 段: " + rel)
        for s in segs:
            if len(s.encode("ascii", "replace")) > LIMITS["seg_bytes"]:
                err("路径段超过 128 字节: " + rel)
            if not SEG_RE.match(s):
                err("路径段字符集违规: %s（段 %r）" % (rel, s))
            if s in ("", ".", "..") or s.endswith("."):
                err("路径段非法: %s（段 %r）" % (rel, s))
            if s.split(".")[0].upper() in RESERVED:
                err("Windows 保留名: " + rel)
        low = rel.lower()
        if low in seen:
            err("大小写不敏感路径冲突: %s 与 %s" % (rel, seen[low]))
        seen[low] = rel

if entries > LIMITS["entries"]:
    err("条目数 %d > %d" % (entries, LIMITS["entries"]))
if files > LIMITS["files"]:
    err("文件数 %d > %d" % (files, LIMITS["files"]))
if total > LIMITS["total_bytes"]:
    err("合计 %d B > %d B" % (total, LIMITS["total_bytes"]))

manifest = None
mpath = os.path.join(root, ".minimax-plugin", "plugin.json")
if not os.path.isfile(mpath):
    err("缺少 .minimax-plugin/plugin.json")
else:
    try:
        with open(mpath, encoding="utf-8") as fh:
            manifest = json.load(fh)
    except Exception as exc:
        err("plugin.json 解析失败: %s" % exc)

if isinstance(manifest, dict):
    for key in ("schemaVersion", "name", "version", "description", "author",
                "icon", "category", "exampleQueries", "apps", "mcpServers", "skills"):
        if key not in manifest:
            err("plugin.json 缺字段: " + key)
    if manifest.get("schemaVersion") != 1:
        err("schemaVersion 必须是 1")
    if not NAME_RE.match(str(manifest.get("name", ""))):
        err("name 不合规: %r" % manifest.get("name"))
    if not SEMVER_RE.match(str(manifest.get("version", ""))):
        err("version 不是 SemVer: %r" % manifest.get("version"))
    if manifest.get("category") not in CATEGORIES:
        err("category 不在枚举里: %r" % manifest.get("category"))
    eq = manifest.get("exampleQueries")
    if not isinstance(eq, list) or not eq or not all(isinstance(x, str) and x.strip() for x in eq):
        err("exampleQueries 必须是非空字符串数组")
    for icon_key in ("icon", "darkIcon"):
        icon = manifest.get(icon_key)
        if icon is None:
            continue
        ipath = os.path.join(root, str(icon))
        if not os.path.isfile(ipath):
            err("%s 文件不存在: %s" % (icon_key, icon))
        elif os.path.splitext(str(icon))[1].lower() not in IMG_EXT:
            err("%s 扩展名不支持: %s" % (icon_key, icon))
    for key in ("apps", "mcpServers", "skills"):
        val = manifest.get(key)
        if not isinstance(val, list):
            err("%s 必须是数组" % key)
            continue
        for p in val:
            if not isinstance(p, str) or not os.path.isfile(os.path.join(root, p)):
                err("%s 引用的文件不存在: %r" % (key, p))
    if not any(manifest.get(k) for k in ("apps", "mcpServers", "skills", "agents", "hooks")):
        err("没有任何有效能力")
elif manifest is not None:
    err("plugin.json 顶层必须是对象")

for p in (manifest.get("mcpServers") or []) if isinstance(manifest, dict) else []:
    fpath = os.path.join(root, p)
    if not os.path.isfile(fpath):
        continue
    try:
        with open(fpath, encoding="utf-8") as fh:
            doc = json.load(fh)
    except Exception as exc:
        err("%s 解析失败: %s" % (p, exc))
        continue
    if doc.get("schemaVersion") != 1:
        err("%s: schemaVersion 必须是 1" % p)
    servers = doc.get("mcpServers")
    if not isinstance(servers, dict) or not servers:
        err("%s: mcpServers 必须是非空对象" % p)
        continue
    for sname, srv in servers.items():
        tag = "%s/%s" % (p, sname)
        if not NAME_RE.match(sname):
            err("%s: server 名不合规" % tag)
        if srv.get("type") not in ("stdio", "streamable-http", "sse"):
            err("%s: type 不支持: %r" % (tag, srv.get("type")))
        for bad in ("auth", "oauth", "http"):
            if bad in srv:
                err("%s: 不允许字段 %s" % (tag, bad))
        to = srv.get("timeout")
        if to is not None and (not isinstance(to, int) or isinstance(to, bool) or to <= 0):
            err("%s: timeout 必须是正整数毫秒" % tag)
        if srv.get("type") == "stdio":
            cmd = srv.get("command", "")
            if not cmd or "/" in cmd or "\\" in cmd:
                err("%s: command 必须是 PATH 里的可执行文件，不能带斜杠" % tag)
            env = srv.get("env", {})
            if not isinstance(env, dict) or not all(isinstance(v, str) for v in env.values()):
                err("%s: env 的值必须都是字符串" % tag)

for p in (manifest.get("skills") or []) if isinstance(manifest, dict) else []:
    if not re.match(r"^skills/[A-Za-z0-9._-]+/SKILL\.md$", p):
        err("skill 引用形式必须是 skills/<name>/SKILL.md: %s" % p)
        continue
    fpath = os.path.join(root, p)
    if not os.path.isfile(fpath):
        continue
    with open(fpath, encoding="utf-8") as fh:
        txt = fh.read()
    if not txt.startswith("---"):
        err("%s: 缺 YAML frontmatter" % p)
        continue
    end = txt.find("\n---", 3)
    fm = txt[3:end] if end > 0 else ""
    dirname = p.split("/")[1]
    nm = re.search(r"^name:[ \t]*(.*)$", fm, re.M)
    if not nm or nm.group(1).strip() != dirname:
        err("%s: frontmatter name 必须等于目录名 %r" % (p, dirname))
    dm = re.search(r"^description:[ \t]*(.*)$", fm, re.M)
    if not dm:
        err("%s: frontmatter 缺 description" % p)
    else:
        v = dm.group(1).strip()
        if v in ("|", ">", "|-", ">-"):
            if not re.search(r"^[ \t]+\S", fm[dm.end():], re.M):
                err("%s: description 块标量为空" % p)
        elif not v:
            err("%s: description 不能为空" % p)

print(json.dumps({
    "root": root, "entries": entries, "files": files, "total_bytes": total,
    "errors": errors,
}, ensure_ascii=False, indent=1))
sys.exit(1 if errors else 0)
