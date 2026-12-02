"""Renders a shader algorithm with some parameter defaults changed, from a
temporary copy of its experiment, through the thumbnails example (so on any
GPU wgpu finds: Metal, or SwiftShader with VK_ICD_FILENAMES):

    variant.py <exp>/<alg> <out.png> [name=value ...] [--time T]

Choice values are option names; --time is how long a stateful shader runs."""
import re, shutil, subprocess, sys, os, pathlib
args = sys.argv[1:]; time = "3"
if "--time" in args: i = args.index("--time"); time = args[i + 1]; del args[i:i + 2]
ident, out, *pairs = args; exp, alg = ident.split("/")
import tempfile
repo = pathlib.Path(__file__).resolve().parents[2]; lib = pathlib.Path(tempfile.mkdtemp(prefix="simlab-variant-"))
shutil.rmtree(lib, ignore_errors=True); shutil.copytree(repo / "experiments" / exp, lib / exp)
for f in (lib / exp).rglob("thumbnail.png"): f.unlink()
toml = lib / exp / alg / "algorithm.toml"; text = toml.read_text()
for pair in pairs:
    name, value = pair.split("=", 1)
    if not re.match(r"^-?[0-9.]+$|^true$|^false$", value): value = f'"{value}"'
    text, n = re.subn(rf'(name = "{name}"\n(?:(?!\[\[)[^\n]*\n)*?default = )[^\n]+', rf"\g<1>{value}", text)
    assert n == 1, f"no param {name}"
toml.write_text(text)
env = dict(os.environ, SIMLAB_EXPERIMENTS=str(lib))
subprocess.run(["cargo", "run", "-q", "-p", "simlab-render", "--example", "thumbnails", "--", "--only", f"{exp}/{alg}", "--time", time], cwd=repo, env=env, check=True)
shutil.copy(lib / exp / alg / "thumbnail.png", out)
shutil.rmtree(lib, ignore_errors=True)
