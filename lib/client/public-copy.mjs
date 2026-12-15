// Public Copy in the tab: route the address, read the log, render a journal's own source with jekyll-enough.
import { resolve } from "../jekyll-enough/lazy.mjs";

export const SITE = "Public Copy";
export const RESERVED = new Set(["lib", "assets", "bin", "node_modules"]);
export const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const FILTERS = {
  antibody_unscheme: (v, [mode] = []) => String(v ?? "").replace(/^https?:/, mode === "label" ? ":" : ""),
  antibody_domain: (v) => { const s = String(v ?? ""); try { return new URL(s).host || s; } catch { return s.replace(/^https?:\/\//, "").split("/")[0]; } },
  antibody_data_key: (v) => String(v ?? "").split("'").join("").replace(/\.md$/, "").split("/").join(""),
  markdownify: (v) => String(v ?? ""),
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const lines = (t) => String(t ?? "").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));

// The latest take of each journal, from the summary log.
export async function journals(get) {
  const out = new Map();
  for (const e of lines(await get("copy.jsonl"))) out.set(e.journal, e);
  return out;
}
export async function latest(get, name) {
  const all = lines(await get(name + ".jsonl"));
  return all[all.length - 1] || null;
}

export function route(pathname) {
  let p = decodeURIComponent(String(pathname || "/")).replace(/\/index\.html?$/, "/");
  if (p === "/") return { kind: "front" };
  const parts = p.split("/").filter(Boolean);
  if (!NAME.test(parts[0]) || RESERVED.has(parts[0]) || parts.some((s) => s === ".." || s.startsWith("."))) return { kind: "missing" };
  const rest = parts.slice(1).join("/");
  if (!rest) return { kind: "journal", journal: parts[0] };
  return { kind: "page", journal: parts[0], path: /\.(md|markdown|html)$/i.test(rest) ? rest : rest + "/" };
}

// Where a page of a journal is read at: its folder's index.md, or the .md file itself, without the .md.
export const addressOf = (name, path) => `/${name}/${String(path).replace(/(^|\/)index\.md$/, "$1").replace(/\.(md|markdown)$/, "/")}`;

// A journal's own absolute links mean its own root.
const rebase = (html, name) => String(html)
  .replace(/(href|src)="\/(?!\/|")/g, `$1="/${name}/`)
  .replace(/href="(?![a-z][a-z0-9+.-]*:|\/\/)([^"#?]+)\.md(#[^"]*)?"/gi, 'href="$1/$2"');

const shell = (title, main) => ({ title: title ? `${title} — ${SITE}` : SITE, html: `<header class="mast"><a href="/">${SITE}</a></header>\n<main>${main}</main>` });
const missing = () => ({ ...shell("Not here", `<h1>Nothing is published at this address</h1><p><a href="/">What is</a>.</p>`), found: false, gaps: [] });
const newest = (a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(a.path).localeCompare(String(b.path));
const listing = (name, pages) => `<ol class="copies">${[...pages].sort(newest).map((p) => { const j = name || p.journal; return `<li><a href="${esc(addressOf(j, p.path))}">${esc(p.title || p.path)}</a>
  <span class="by">${[p.author, p.date].filter(Boolean).map(esc).join(" · ")}${name ? "" : ` · <a href="/${esc(j)}/">${esc(j)}</a>`}</span></li>`; }).join("\n")}</ol>`;
const ejectedList = (leaf) => (leaf.ejected || []).length ? `<h2>Elsewhere</h2><ul class="copies">${leaf.ejected.map((x) => `<li>${esc(x.path)} <span class="by">${x.url && /^https?:/.test(x.url) ? `<a href="${esc(x.url)}">${esc(x.url.replace(/^https?:\/\//, ""))}</a>` : "addressed by its own repository"} at <code>${esc(x.commit.slice(0, 7))}</code></span></li>`).join("")}</ul>` : "";

// The ISO week a date falls in (2026-W50): what was written that week, whenever it arrived.
export function isoWeek(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const y = d.getUTCFullYear(), jan4 = new Date(Date.UTC(y, 0, 4));
  return `${y}-W${String(1 + Math.round(((d - jan4) / 864e5 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7)).padStart(2, "0")}`;
}
const provenance = (e) => e ? `<footer class="provenance">${esc(e.journal)} as its writer sent it: <code title="${esc(e.source)}">${esc(String(e.source).slice(0, 7))}</code>${e.made ? `, made ${esc(String(e.made).slice(0, 10))}` : ""}, taken ${esc(String(e.taken).slice(0, 10))}. <a href="/${esc(e.journal)}.jsonl">Its log</a>.</footer>` : "";

async function page(name, path, get) {
  const fetchText = async (key) => {
    if (key === "_config.yml") return get("_config.yml");
    if (key.startsWith("_layouts/")) return get("lib/layouts/copy.html");
    if (key.startsWith("_includes/")) return (await get(`${name}/${key}`)) ?? get(key);
    if (key.startsWith("_data/")) return null;
    return get(key);
  };
  const made = await resolve(fetchText, { path: `${name}/${path}`, filters: FILTERS });
  if (made.face === "none" && path.endsWith("/") && path !== "/") return resolve(fetchText, { path: `${name}/${path.slice(0, -1)}.md`, filters: FILTERS });
  return made;
}

// Render an address. get(path) answers a served file's text, or null. Returns { title, html, found, gaps }.
export async function render(pathname, get) {
  const r = route(pathname);
  if (r.kind === "front") {
    const all = [...(await journals(get)).values()];
    if (!all.length) return { ...shell("", "<p>Nothing is published yet.</p>"), found: true, gaps: [] };
    const weeks = new Map();
    for (const e of all) {
      const leaf = await latest(get, e.journal);
      const pages = leaf ? [...(leaf.pages || [])] : [];
      if (leaf && leaf.door) pages.push({ title: e.journal, date: String(leaf.made).slice(0, 10), ...leaf.door });
      for (const p of pages) {
        const w = isoWeek(p.date) || "undated";
        if (!weeks.has(w)) weeks.set(w, []);
        weeks.get(w).push({ ...p, journal: e.journal });
      }
    }
    const order = [...weeks.keys()].sort((a, b) => (a === "undated") - (b === "undated") || b.localeCompare(a));
    const body = order.map((w) => `<section class="week"><h2>${esc(w)}</h2>${listing(null, weeks.get(w))}</section>`).join("\n");
    return { ...shell("", body), found: true, gaps: [] };
  }
  if (r.kind === "missing") return missing();
  const leaf = await latest(get, r.journal);
  if (!leaf) return missing();
  if (r.kind === "journal" && !leaf.door) {
    return { ...shell(r.journal, `<h1>${esc(r.journal)}</h1>${listing(r.journal, leaf.pages || [])}${ejectedList(leaf)}${provenance(leaf)}`), found: true, gaps: [] };
  }
  const made = await page(r.journal, r.kind === "journal" ? "" : r.path, get);
  if (made.face === "none") return missing();
  const html = rebase(made.html, r.journal).replace(/<\/main>\s*$/, provenance(leaf) + "</main>");
  return { title: made.title ? `${made.title} — ${SITE}` : SITE, html, found: true, gaps: made.gaps };
}

if (typeof document !== "undefined" && typeof location !== "undefined") {
  // A host that answers every address with the shell answers a missing file with it too.
  const get = async (path) => {
    const res = await fetch("/" + path.split("/").map(encodeURIComponent).join("/"), { cache: "no-cache" });
    if (!res.ok) return null;
    const text = await res.text();
    return text.includes('src="/lib/client/public-copy.mjs"') && /^<!doctype html>/i.test(text) ? null : text;
  };
  render(location.pathname, get).then(({ title, html, gaps }) => {
    document.title = title;
    document.body.innerHTML = html;
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
    if (gaps.length) console.warn("public-copy: missing while rendering:", gaps);
  }).catch((e) => { document.body.textContent = "This page could not be shown: " + (e && e.message || e); });
}
