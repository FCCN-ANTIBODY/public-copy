#!/usr/bin/env node
// The smoke test a pin can wait on: every journal is byte for byte the tree its log names, and every address renders.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, statSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { render, journals, latest, addressOf } from "../lib/client/public-copy.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const ok = (n, c) => c ? pass++ : (fail++, console.log("  FAIL: " + n));
const get = async (p) => { const f = join(root, p); return existsSync(f) && statSync(f).isFile() ? readFileSync(f, "utf8") : null; };

const shell = await get("index.html");
ok("404.html is the shell", (await get("404.html")) === shell);
ok("_redirects answers every address with the shell", /^\/\*\s+\/index\.html\s+200$/m.test((await get("_redirects")) || ""));

const tmp = mkdtempSync(join(tmpdir(), "check-"));
try {
  const all = await journals(get);
  for (const [name, e] of all) {
    const leaf = await latest(get, name);
    ok(`${name}: the summary and its own log agree`, leaf && leaf.source === e.source && leaf.tree === e.tree);
    const env = { ...process.env, GIT_INDEX_FILE: join(tmp, name + ".index") };
    execFileSync("git", ["--work-tree", root, "add", "-f", "--", name], { cwd: root, env, stdio: "ignore" });
    for (const x of leaf.ejected || []) execFileSync("git", ["update-index", "--add", "--cacheinfo", `160000,${x.commit},${name}/${x.path}`], { cwd: root, env });
    const tree = execFileSync("git", ["write-tree", "--prefix", name + "/"], { cwd: root, env, encoding: "utf8" }).trim();
    ok(`${name}: byte for byte the tree its log names (${e.tree.slice(0, 7)})`, tree === e.tree);
    const front = await render(`/${name}/`, get);
    ok(`/${name}/ renders`, front.found && front.html.includes("<main>"));
    for (const p of leaf.pages || []) {
      const at = addressOf(name, p.path);
      const r = await render(at, get);
      ok(`${at} renders`, r.found && r.html.includes("<main>") && !/\{%|\{\{/.test(r.html.replace(/<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>/g, "")));
    }
  }
  ok("the front page renders", (await render("/", get)).found);
  ok("a missing address says so", !(await render("/no-such-journal/", get)).found);
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log(`check: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
