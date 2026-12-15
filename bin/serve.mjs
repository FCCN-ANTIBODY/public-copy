#!/usr/bin/env node
// Serve this folder the way Pages does with _redirects: a file if there is one, the shell otherwise. bin/serve.mjs [PORT]
import { createServer } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { join, dirname, normalize, extname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".pdf": "application/pdf", ".woff2": "font/woff2" };
const port = Number(process.argv[2] || 8740);
createServer((req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  let file = join(root, p);
  try { if (!statSync(file).isFile()) throw 0; } catch { file = join(root, "index.html"); }
  res.writeHead(200, { "content-type": (TYPES[extname(file)] || "text/plain") + "; charset=utf-8", "x-content-type-options": "nosniff" });
  res.end(readFileSync(file));
}).listen(port, () => console.log(`serve: http://localhost:${port}/`));
