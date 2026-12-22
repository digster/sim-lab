"""Runs a GLSL algorithm on the processor, from its own source: every pass is
turned into C++ with GLM (whose types and functions are GLSL's), compiled and
stepped as the app steps it. Where there is only a software GPU this is several
times faster, and the buffers can be read out.

    glsl_cpu.py <exp>/<alg> <out.png> [name=value ...] [--steps N]
        [--shots a,b,c]                 pictures after so many steps too: <out>-a.png
        [--size 640x400]                the pane, in pixels
        [--drag x0,y0,x1,y1@from-to]    the pointer pressed, from place to place (0..1, y upwards)
        [--dump buffer:file]            a buffer at the end: width x height x 4 floats, from the bottom

It needs g++ and GLM (`apt-get install libglm-dev`). It knows the GLSL written
here, not all of it: full-screen shaders with buffers, no meshes, no textures from
files, and no camera (what a picture needs one for comes out as nonsense, its
buffers do not). The app's own renderer remains the judge (`variant.py`)."""
import hashlib, os, pathlib, re, subprocess, sys, tempfile, tomllib
import numpy as np
import pngio

REPO = pathlib.Path(__file__).resolve().parents[2]
args = sys.argv[1:]


def take(name, default):
    """Every value given for an option, taken out of the arguments."""
    found = []
    while name in args:
        i = args.index(name)
        found.append(args[i + 1])
        del args[i:i + 2]
    return found or default


steps = int(take("--steps", ["100"])[0])
shots = [int(v) for v in take("--shots", [""])[0].split(",") if v]
width, height = map(int, take("--size", ["640x400"])[0].split("x"))
drags = take("--drag", [])
dumps = [d.split(":", 1) for d in take("--dump", [])]
ident, out, *pairs = args
folder = REPO / "experiments" / ident
manifest = tomllib.loads((folder / "algorithm.toml").read_text())
given = dict(p.split("=", 1) for p in pairs)


def constant(p):
    """A parameter as a C++ constant: choices as their place in the list, as in the app."""
    v = given.pop(p["name"], p.get("default"))
    kind = p["type"]
    if kind == "choice":
        return f"static constexpr int {p['name']} = {p['options'].index(v)};"
    if kind == "bool":
        return f"static constexpr int {p['name']} = {int(str(v).lower() == 'true')};"
    if kind == "int":
        return f"static constexpr int {p['name']} = {int(v)};"
    if kind == "color":
        rgb = ", ".join(str(int(v.lstrip("#")[i:i + 2], 16) / 255) for i in (0, 2, 4))
        return f"const vec3 {p['name']} = vec3({rgb});"
    return f"static constexpr float {p['name']} = {float(v)};"


constants = "\n".join(constant(p) for p in manifest.get("params", []))
assert not given, f"no such parameters: {', '.join(given)}"


def cpp(source):
    """GLSL to C++: `out` arguments, array constructors, and swizzles as calls."""
    source = re.sub(r"\b(?:inout|out)\s+(\w+)\s+(\w+)", r"\1& \2", source)
    source = re.sub(r"([(,]\s*)in\s+(\w+\s+\w+)", r"\1\2", source)
    source = re.sub(r"(\w+ \w+\[\d*\]) = \w+\[\d*\]\((.*?)\);", r"\1 = {\2};", source, flags=re.S)
    source = re.sub(r"\.([xyzw]{2,4}|[rgba]{2,4})\b(?!\s*\()", r".\1()", source)
    return source.replace("void main()", "void run()")


buffers = manifest["shader"].get("buffers", [])
passes = [b["file"] for b in buffers]
libraries = "\n".join(f'#line 1 "{f}"\n{cpp((folder / f).read_text())}' for f in manifest["files"] if f.endswith(".glsl"))
image = next(f for f in manifest["files"] if f.endswith(".frag") and f not in passes)


def unit(name, file):
    """One pass as a struct of its own, so that nothing in it meets another's names. Buffers are macros, as
    in the app, so that a variable of the same name is refused here too."""
    source = cpp((folder / file).read_text())
    names = "\n".join(f"#define {b['name']} static_cast<const Image&>(B_{b['name']})" for b in buffers)
    undo = "\n".join(f"#undef {n}" for n in [b["name"] for b in buffers] + sorted(set(re.findall(r"#define (\w+)", libraries + source))))
    return f'{names}\nstruct P_{name} : Pass {{\n{constants}\n{libraries}\n#line 1 "{file}"\n{source}\n}};\n{undo}\n'


HEAD = r"""
#define GLM_FORCE_SWIZZLE
#include <glm/glm.hpp>
#include <glm/ext.hpp>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#ifdef __SSE__
#include <xmmintrin.h>
#endif
using namespace glm;
struct Image {
  int w = 1, h = 1; bool wrap = false; std::vector<vec4> now, next;
  void size(int a, int b) { w = a; h = b; now.assign(a * b, vec4(0)); next = now; }
};
static inline vec4 texelFetch(const Image& t, ivec2 p, int) { return p.x < 0 || p.y < 0 || p.x >= t.w || p.y >= t.h ? vec4(0) : t.now[p.y * t.w + p.x]; }
static inline ivec2 textureSize(const Image& t, int) { return ivec2(t.w, t.h); }
static inline vec4 textureLod(const Image& t, vec2 uv, float) {
  vec2 q = uv * vec2(t.w, t.h) - 0.5f; ivec2 i = ivec2(floor(q)); vec2 f = q - vec2(i);
  auto at = [&](int x, int y) {
    if (t.wrap) { x = ((x % t.w) + t.w) % t.w; y = ((y % t.h) + t.h) % t.h; } else { x = clamp(x, 0, t.w - 1); y = clamp(y, 0, t.h - 1); }
    return t.now[y * t.w + x]; };
  return mix(mix(at(i.x, i.y), at(i.x + 1, i.y), f.x), mix(at(i.x, i.y + 1), at(i.x + 1, i.y + 1), f.x), f.y);
}
static inline vec4 texture(const Image& t, vec2 uv) { return textureLod(t, uv, 0); }
struct Pass { vec2 fragCoord, uv; vec4 fragColor; int iStep, iFrame; vec3 iResolution; vec4 iMouse; float iTime, iTimeDelta;
  // A camera that looks at nothing: enough for passes that do not use it.
  mat4 view = mat4(1), projection = mat4(1), viewProjection = mat4(1), inverseViewProjection = mat4(1); vec3 cameraPosition = vec3(0, 0, 9); };
struct Drag { float a, b, c, d; int from, to; };
"""
RUN = r"""
template <class P> void draw(std::vector<vec4>& to, int w, int h, int step, vec4 mouse) {
#pragma omp parallel
  {
    // Numbers too small for a float's full precision count as nothing, as on a GPU; the processor would crawl.
#ifdef __SSE__
    _mm_setcsr(_mm_getcsr() | 0x8040);
#endif
    P p; p.iStep = step; p.iFrame = step / 8; p.iResolution = vec3(w, h, 1); p.iMouse = mouse; p.iTime = step / 480.f; p.iTimeDelta = 1 / 60.f;
#pragma omp for schedule(dynamic, 8)
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
      p.fragCoord = vec2(x + 0.5f, y + 0.5f); p.uv = p.fragCoord / vec2(w, h); p.fragColor = vec4(0); p.run(); to[y * w + x] = p.fragColor;
    }
  }
}
static void save(const char* name, const std::vector<vec4>& d) { FILE* o = fopen(name, "wb"); fwrite(d.data(), 16, d.size(), o); fclose(o); }
int main(int n, char** v) {
  int W = atoi(v[1]), H = atoi(v[2]), steps = atoi(v[3]); std::vector<int> shots; std::vector<Drag> drags;
  for (char* s = strtok(v[4], ","); s; s = strtok(0, ",")) shots.push_back(atoi(s));
  for (int i = 6; i < n; i++) { Drag d; sscanf(v[i], "%f,%f,%f,%f@%d-%d", &d.a, &d.b, &d.c, &d.d, &d.from, &d.to); drags.push_back(d); }
"""
code = HEAD + "".join(f"static Image B_{b['name']};\n" for b in buffers) + "".join(unit(b["name"], b["file"]) for b in buffers) + unit("image", image) + RUN
for b in buffers:
    size = f"{b['width']}, {b['height']}" if "width" in b else f"max(1, int(W * {b.get('scale', 1)} + 0.5)), max(1, int(H * {b.get('scale', 1)} + 0.5))"
    code += f"  B_{b['name']}.size({size}); B_{b['name']}.wrap = {int(b.get('wrap') == 'repeat')};\n"
code += r"""  for (int s = 0; s <= steps; s++) {
    bool shot = s == steps; for (int k : shots) shot |= k == s;
    if (shot) { std::vector<vec4> im(W * H); draw<P_image>(im, W, H, s, vec4(0)); char f[600]; snprintf(f, 600, "%s-%d", v[5], s); save(f, im); }
    if (s == steps) break;
    vec2 m(0); float down = 0;
    for (auto& d : drags) if (s >= d.from && s < d.to) { float t = float(s - d.from) / (d.to - d.from); m = vec2(mix(d.a, d.c, t), mix(d.b, d.d, t)); down = 1; }
"""
for b in buffers:
    t = f"B_{b['name']}"
    code += f"    for (int r = 0; r < {b.get('repeat', 1)}; r++) {{ draw<P_{b['name']}>({t}.next, {t}.w, {t}.h, s, vec4(m.x * {t}.w, m.y * {t}.h, down, down)); std::swap({t}.now, {t}.next); }}\n"
code += "  }\n" + "".join(f'  save("{f}", B_{name}.now);\n' for name, f in dumps) + "}\n"

# Compiled once for every source; literals are floats, as they are in GLSL.
cache = pathlib.Path(tempfile.gettempdir()) / "simlab-glsl-cpu"
cache.mkdir(exist_ok=True)
program = cache / hashlib.sha1(code.encode()).hexdigest()[:16]
if not program.exists():
    program.with_suffix(".cpp").write_text(code)
    flags = ["-std=c++20", "-O2", "-march=native", "-fopenmp", "-fsingle-precision-constant", "-fno-math-errno", "-fpermissive", "-w"]
    built = subprocess.run(["g++", *flags, str(program.with_suffix(".cpp")), "-o", str(program)], capture_output=True, text=True)
    if built.returncode:
        sys.exit("\n".join(line for line in built.stderr.splitlines() if "error" in line)[:4000])
stem = str(cache / f"{program.name}-{os.getpid()}")
subprocess.run([str(program), str(width), str(height), str(steps), ",".join(map(str, shots)) or "-1", stem, *drags], check=True)
for s in sorted({*shots, steps}):
    raw = pathlib.Path(f"{stem}-{s}")
    picture = np.fromfile(raw, np.float32).reshape(height, width, 4)[::-1, :, :3]
    raw.unlink()
    assert np.isfinite(picture).all() or "inverseViewProjection" in code.split("mat4(1); vec3", 1)[1], f"not a number in the picture after {s} steps"
    name = out if s == steps else re.sub(r"\.png$", f"-{s}.png", out)
    pathlib.Path(name).write_bytes(pngio.encode((np.clip(picture, 0, 1) * 255 + 0.5).astype(np.uint8)))
