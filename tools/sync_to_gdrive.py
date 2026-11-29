#!/usr/bin/env python3
"""Sync project to Google Drive in place (uses .gdrive_sync_manifest.json)."""
import hashlib, json, os, subprocess, re
NAME = "Sunset_Boulevard_Oyun"; M = ".gdrive_sync_manifest.json"
SKIP = {".git", "node_modules", "__pycache__"}
man = json.load(open(M)) if os.path.exists(M) else {"folders": {}, "files": {}}
def run(*a):
    return subprocess.run(["gdrive", *a], capture_output=True, text=True, check=True).stdout
def fid(out):
    m = re.search(r"[A-Za-z0-9_-]{25,}", out); return m.group(0)
def folder(path, parent):
    if path in man["folders"]: return man["folders"][path]
    i = fid(run("mutate", "mkdir", os.path.basename(path) or NAME, "--parent", parent) if parent else run("mutate", "mkdir", NAME))
    man["folders"][path] = i; return i
root = folder("", None)
for d, ds, fs in os.walk("."):
    ds[:] = [x for x in ds if x not in SKIP]
    rel = os.path.relpath(d, ".").replace("./", ""); rel = "" if rel == "." else rel
    pid = folder(rel, root) if rel == "" else folder(rel, folder(os.path.dirname(rel), root) if os.path.dirname(rel) else root)
    for f in fs:
        if f == M: continue
        p = os.path.join(rel, f); h = hashlib.sha256(open(p, "rb").read()).hexdigest()
        e = man["files"].get(p)
        if e and e["hash"] == h: continue
        if e: run("mutate", "update", e["id"], p); e["hash"] = h
        else: man["files"][p] = {"id": fid(run("mutate", "upload", p, "--parent", pid)), "hash": h}
        json.dump(man, open(M, "w"), indent=1)
json.dump(man, open(M, "w"), indent=1); print("ROOT", root)
