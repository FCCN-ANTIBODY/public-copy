// A journal taken in from a checkout and from a bundle, then the smoke test over the result. Run: node test/take.test.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const ok = (n, c) => c ? pass++ : (fail++, console.log("  FAIL: " + n));
const env = { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.invalid" };
const run = (cwd, cmd, ...a) => execFileSync(cmd, a, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const git = (cwd, ...a) => run(cwd, "git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a);

const tmp = mkdtempSync(join(tmpdir(), "take-test-"));
try {
  const site = join(tmp, "site");
  cpSync(root, site, { recursive: true, filter: (s) => !/\/(\.git|test|node_modules)(\/|$)/.test(s.slice(root.length)) });
  for (const f of ["copy.jsonl"]) writeFileSync(join(site, f), "");
  git(site, "init", "-q", "-b", "main"); git(site, "add", "."); git(site, "commit", "-qm", "site");

  const j = join(tmp, "writer");
  mkdirSync(join(j, "First-Letter/exhibits"), { recursive: true });
  writeFileSync(join(j, "First-Letter/index.md"), '---\ntitle: First Letter\nauthor: A Writer\ndate: 2026-12-01\n---\n\nDear council, see [the next](/Second/).\n\n{% include figure.html file="a.png" caption="A picture." %}\n');
  writeFileSync(join(j, "First-Letter/exhibits/a.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  mkdirSync(join(j, "Second")); writeFileSync(join(j, "Second/index.md"), "---\ntitle: Second\nauthor: A Writer\ndate: 2025-06-02\n---\n\nLater, about earlier.\n");
  writeFileSync(join(j, "README.md"), "# not a page\n");
  git(j, "init", "-q", "-b", "main"); git(j, "add", "."); git(j, "commit", "-qm", "one");

  console.log(run(site, "node", "bin/take.mjs", "a-writer", j).trim());
  const leaf = JSON.parse(readFileSync(join(site, "a-writer.jsonl"), "utf8"));
  ok("logs the source commit and its tree", leaf.source === git(j, "rev-parse", "HEAD").trim() && leaf.tree === git(j, "rev-parse", "HEAD^{tree}").trim());
  ok("lists the pages, not the readme", leaf.pages.map((p) => p.path).join() === "First-Letter/index.md,Second/index.md" && !leaf.door);
  ok("the binary travels", readFileSync(join(site, "a-writer/First-Letter/exhibits/a.png")).length === 4);
  const log = git(site, "log", "-1", "--format=%s%n%b");
  ok("one commit, saying what it took", /^Take a-writer at [0-9a-f]{7}: 4 files, 4 changed/.test(log) && log.includes(`Source: ${leaf.source}`) && /^Made: /m.test(log));
  ok("the commit holds only the journal and the logs", git(site, "show", "--name-only", "--format=", "HEAD").trim().split("\n").every((f) => f.startsWith("a-writer") || f === "copy.jsonl"));

  writeFileSync(join(j, "Second/index.md"), "---\ntitle: Second\nauthor: A Writer\ndate: 2025-06-02\n---\n\nLater, about earlier, and corrected.\n");
  git(j, "commit", "-qam", "two");
  git(j, "bundle", "create", "-q", join(tmp, "w.bundle"), "main");
  console.log(run(site, "node", "bin/take.mjs", "a-writer", join(tmp, "w.bundle")).trim());
  const both = readFileSync(join(site, "a-writer.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  ok("a second take appends, from a bundle, naming only what changed", both.length === 2 && both[1].from === "bundle" && both[1].changed.join() === "Second/index.md");

  const check = run(site, "node", "bin/check.mjs");
  ok("the smoke test passes over it", /check: \d+ passed, 0 failed/.test(check));
  writeFileSync(join(site, "a-writer/Second/index.md"), "tampered\n");
  let caught = false; try { run(site, "node", "bin/check.mjs"); } catch (e) { caught = /byte for byte/.test(String(e.stdout)); }
  ok("a journal that is not the tree its log names fails it", caught);
  let refused = false; try { run(site, "node", "bin/take.mjs", "lib", j); } catch { refused = true; }
  ok("a journal cannot take the site's own name", refused);
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log(`take: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
