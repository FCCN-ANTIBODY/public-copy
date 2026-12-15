#!/usr/bin/env node
// Take a journal in as its own source, as one commit: bin/take.mjs NAME SOURCE [--no-commit]. SOURCE is a git bundle or a checkout.
// A checkout that cooks _intermediates/ is taken as that; otherwise its whole tree. Gitlinks are not followed.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, statSync, appendFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve as resolvePath } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { NAME, RESERVED } from "../lib/client/public-copy.mjs";
import { frontMatter } from "../lib/jekyll-enough/yaml.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const args = process.argv.slice(2);
const commitIt = !args.includes("--no-commit");
const [name, source] = args.filter((a) => a !== "--no-commit");
if (!name || !source) { console.error("usage: bin/take.mjs NAME SOURCE"); process.exit(2); }
if (!NAME.test(name) || RESERVED.has(name) || existsSync(join(root, name)) && !existsSync(join(root, name + ".jsonl"))) {
  console.error(`take: ${name} is not a name a journal can have here`); process.exit(2);
}

const tmp = mkdtempSync(join(tmpdir(), "take-"));
try {
  let repo = resolvePath(source), from = "checkout", rev = "HEAD";
  if (statSync(repo).isFile()) {
    from = "bundle";
    const heads = git(tmp, "bundle", "list-heads", repo).split("\n").filter(Boolean).map((l) => l.split(" "));
    const head = heads.find(([, ref]) => ref === "HEAD") || heads.find(([, ref]) => /^refs\/heads\//.test(ref));
    if (!head) throw new Error("the bundle names no branch");
    git(tmp, "init", "-q", "--bare", "repo");
    git(join(tmp, "repo"), "fetch", "-q", repo, head[1]);
    repo = join(tmp, "repo"); rev = head[0];
  }
  const commit = git(repo, "rev-parse", rev);
  const cooked = git(repo, "ls-tree", "-d", "--name-only", commit, "_intermediates") === "_intermediates";
  const tree = git(repo, "rev-parse", cooked ? `${commit}:_intermediates` : `${commit}^{tree}`);
  const made = git(repo, "log", "-1", "--format=%aI", commit);
  const urls = {};
  try { for (const l of git(repo, "config", "--blob", `${tree}:.gitmodules`, "--get-regexp", "^submodule\\..*\\.url$").split("\n")) { const [k, v] = l.split(" "); urls[k.replace(/^submodule\./, "").replace(/\.url$/, "")] = v; } } catch { /* no .gitmodules */ }
  const ejected = git(repo, "ls-tree", "-r", tree).split("\n").map((l) => /^160000 commit ([0-9a-f]+)\t(.*)$/.exec(l)).filter(Boolean)
    .map(([, commit, path]) => ({ path, commit, ...(urls[path] ? { url: urls[path] } : {}) }));

  const files = (dir) => existsSync(dir) ? readdirSync(dir, { recursive: true }).filter((f) => statSync(join(dir, f)).isFile()) : [];
  const hashes = (dir) => new Map(files(dir).map((f) => [f, createHash("sha256").update(readFileSync(join(dir, f))).digest("hex")]));
  const at = join(root, name);
  const before = hashes(at);
  rmSync(at, { recursive: true, force: true });
  mkdirSync(at);
  execFileSync("sh", ["-c", `git -C "$1" archive "$2" | tar -x -C "$3"`, "sh", repo, tree, at]);
  const after = hashes(at);
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter((f) => before.get(f) !== after.get(f)).sort();

  const describe = (f) => {
    const text = readFileSync(join(at, f), "utf8");
    const { data } = frontMatter(text);
    if (!/^---\r?\n/.test(text) || !data || data.published === false || !(data.title || data.author)) return null;
    const date = data.date instanceof Date ? data.date.toISOString().slice(0, 10) : data.date;
    return Object.fromEntries(Object.entries({ path: f, title: data.title, author: data.author, date }).filter(([, v]) => v != null && v !== ""));
  };
  const pages = [];
  for (const f of [...after.keys()].sort()) {
    if (!/\.(md|markdown)$/.test(f) || f === "index.md" || f.split("/").some((s) => s.startsWith("_") || s.startsWith("."))) continue;
    const p = describe(f);
    if (p) pages.push(p);
  }
  const taken = new Date().toISOString();
  const door = after.has("index.md") ? (describe("index.md") || { path: "index.md" }) : null;
  appendFileSync(join(root, name + ".jsonl"), JSON.stringify({ journal: name, source: commit, tree, made, taken, from, cooked, door, files: after.size, changed, pages, ejected }) + "\n");
  appendFileSync(join(root, "copy.jsonl"), JSON.stringify({ journal: name, source: commit, tree, made, taken, files: after.size, changed: changed.length }) + "\n");
  if (commitIt) {
    const msg = [`Take ${name} at ${commit.slice(0, 7)}: ${after.size} files, ${changed.length} changed`, "",
      `Journal: ${name}`, `Source: ${commit}`, `Tree: ${tree}`, `Made: ${made}`, `Taken: ${taken}`, `From: ${from}${cooked ? ", its _intermediates" : ""}`].join("\n");
    git(root, "add", "-A", "--", name, name + ".jsonl", "copy.jsonl");
    git(root, "commit", "-q", "-m", msg, "--", name, name + ".jsonl", "copy.jsonl");
  }
  console.log(`take: ${name} at ${commit.slice(0, 7)}${cooked ? " (its intermediates)" : ""}: ${after.size} files, ${changed.length} changed, ${pages.length} pages${door ? ", a front door" : ""}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
