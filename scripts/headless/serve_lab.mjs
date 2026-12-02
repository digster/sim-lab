// Serves the library's sketch files like the app's lab:// route does:
// /web/<exp>/<alg>/<file> for files the algorithm lists, and
// /web/<exp>/shared/<file> when some algorithm of <exp> lists ../shared/<file>.
// TypeScript is served with its types stripped. CORS open, never cached.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";

const root = process.argv[2];
const port = Number(process.argv[3] ?? 5180);
const listed = (dir) => {
  try {
    const json = execFileSync("python3", ["-c", "import tomllib,json,sys; print(json.dumps(tomllib.load(open(sys.argv[1],'rb')).get('files',[])))", path.join(dir, "algorithm.toml")]);
    return JSON.parse(json);
  } catch {
    return [];
  }
};
http
  .createServer((req, res) => {
    const parts = decodeURIComponent(new URL(req.url, "http://x").pathname).split("/").filter(Boolean);
    const [web, exp, alg, ...rest] = parts;
    const file = rest.join("/");
    let target = null;
    if (web === "web" && exp && alg && file && !file.split("/").includes("..")) {
      const expDir = path.join(root, exp);
      if (alg === "shared") {
        const algs = fs.readdirSync(expDir).filter((a) => fs.existsSync(path.join(expDir, a, "algorithm.toml")));
        if (algs.some((a) => listed(path.join(expDir, a)).includes(`../shared/${file}`))) target = path.join(expDir, "shared", file);
      } else if (listed(path.join(expDir, alg)).includes(file)) target = path.join(expDir, alg, file);
    }
    const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
    if (!target || !fs.existsSync(target)) {
      res.writeHead(404, headers).end("not a listed file");
      return;
    }
    let body = fs.readFileSync(target, "utf8");
    if (/\.m?ts$/.test(target)) {
      try {
        body = stripTypeScriptTypes(body, { mode: "strip" });
      } catch (e) {
        body = `throw new SyntaxError(${JSON.stringify(`${file}: ${e.message}`)});`;
      }
    }
    res.writeHead(200, { ...headers, "Content-Type": "text/javascript; charset=utf-8" }).end(body);
  })
  .listen(port, () => console.log(`lab files on :${port}`));
