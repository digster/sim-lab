// kit.ts and view3.ts are copied into every experiment that uses them (an
// experiment can only list its own shared files). The originals are here;
// scripts/sync-kit.sh refreshes the copies.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
let failures = 0;
let copies = 0;
for (const file of ["kit.ts", "view3.ts"]) {
  const original = fs.readFileSync(path.join(root, "destruction/shared", file), "utf8");
  for (const experiment of fs.readdirSync(root)) {
    const copy = path.join(root, experiment, "shared", file);
    if (experiment === "destruction" || !fs.existsSync(copy)) continue;
    copies++;
    if (fs.readFileSync(copy, "utf8") !== original) {
      failures++;
      console.log(`FAIL: ${experiment}/shared/${file} differs from destruction/shared/${file}: run scripts/sync-kit.sh`);
    }
  }
}
console.log(`copies of the kit: ${copies} checked, ${failures} failures`);
if (failures > 0) process.exit(1);
