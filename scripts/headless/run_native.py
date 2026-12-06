"""Runs a native Sim Lab algorithm headless, as the app would, and saves its
output: build, run with SIMLAB_* set, feed stdin (params, pointer), read the
frame file (frames) or SIMLAB_OUT (image), stop with quit.

usage: run_native.py <algorithm dir> --seconds N --out out.png [--size 1280x800]
       [--params '{"k": v}'] [--drag x0,y0,x1,y1] [--thumb] [--output frames]

--output frames runs a program as if its manifest said output = "frames":
for surface programs that can also write frames (Sand and Snow's shared
view does, when SIMLAB_FRAMES is set), so they can be checked headless."""
import argparse, json, os, subprocess, sys, tempfile, threading, time, tomllib, struct, pathlib
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import pngio

a = argparse.ArgumentParser()
a.add_argument("dir"); a.add_argument("--seconds", type=float, default=5); a.add_argument("--out", required=True)
a.add_argument("--size", default="1280x800"); a.add_argument("--params", default="{}"); a.add_argument("--drag")
a.add_argument("--thumb", action="store_true", help="shrink to a 640x400 thumbnail")
a.add_argument("--output", help="override the manifest's output (frames, for surface programs that can write frames)")
args = a.parse_args()
d = pathlib.Path(args.dir).resolve(); m = tomllib.loads((d / "algorithm.toml").read_text())
w, h = map(int, args.size.split("x"))
if args.output: m["output"] = args.output
params = {p["name"]: p["default"] for p in m.get("params", [])}; params.update(json.loads(args.params))
tmp = tempfile.mkdtemp(); env = dict(os.environ, SIMLAB_PARAMS=json.dumps(params), SIMLAB_WIDTH=str(w), SIMLAB_HEIGHT=str(h))
frames = os.path.join(tmp, "frames"); out = os.path.join(tmp, "out"); os.mkdir(out)
env["SIMLAB_FRAMES" if m["output"] == "frames" else "SIMLAB_OUT"] = frames if m["output"] == "frames" else out
if m.get("build"):
    t = time.time(); b = subprocess.run(m["build"], shell=True, cwd=d, env=env, capture_output=True, text=True)
    print(f"build {b.returncode} in {time.time()-t:.1f}s", b.stderr[-2000:] if b.returncode else "")
    if b.returncode: sys.exit(1)
p = subprocess.Popen(m["run"], shell=True, cwd=d, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
last = {"buffer": None, "frames": 0}; logs = []
def read_out():
    for line in p.stdout:
        try: msg = json.loads(line)
        except Exception: msg = None
        if isinstance(msg, dict) and msg.get("type") == "frame": last["buffer"] = msg["buffer"]; last["frames"] += 1
        else: logs.append(line.rstrip())
def read_err():
    for line in p.stderr: logs.append("ERR " + line.rstrip())
threading.Thread(target=read_out, daemon=True).start(); threading.Thread(target=read_err, daemon=True).start()
send = lambda o: (p.stdin.write(json.dumps(o) + "\n"), p.stdin.flush())
start = time.time()
if args.drag:
    x0, y0, x1, y1 = map(float, args.drag.split(",")); time.sleep(min(1.0, args.seconds / 3))
    send({"type": "pointer", "kind": "down", "x": x0, "y": y0, "buttons": 1})
    for i in range(1, 21):
        t = i / 20; send({"type": "pointer", "kind": "move", "x": x0 + (x1 - x0) * t, "y": y0 + (y1 - y0) * t, "buttons": 1}); time.sleep(0.03)
    send({"type": "pointer", "kind": "up", "x": x1, "y": y1, "buttons": 0})
while time.time() - start < args.seconds and p.poll() is None: time.sleep(0.1)
elapsed = time.time() - start
if m["output"] == "frames":
    raw = open(frames, "rb").read(); magic, ver, fw, fh, nb, fmt = struct.unpack("<4sIIIII", raw[:24])
    buf = last["buffer"] or 0; size = fw * fh * 4
    img = np.frombuffer(raw[32 + buf * size: 32 + (buf + 1) * size], np.uint8).reshape(fh, fw, 4)
    print(f"{last['frames']} frames in {elapsed:.1f}s ({last['frames']/elapsed:.1f} fps), frame {fw}x{fh}")
else:
    pngs = sorted(pathlib.Path(out).glob("*.png"), key=lambda q: q.stat().st_mtime)
    if not pngs: print("no image written"); img = None
    else: img = pngio.decode(pngs[-1].read_bytes()); print(f"image {img.shape[1]}x{img.shape[0]} after {elapsed:.1f}s")
send({"type": "quit"}); p.stdin.close()
try: code = p.wait(5)
except subprocess.TimeoutExpired: p.kill(); code = "killed"
print("exit", code); print("\n".join(logs[-15:]))
if img is not None:
    if args.thumb: img = pngio.fit(img)
    open(args.out, "wb").write(pngio.encode(img)); print("wrote", args.out)
