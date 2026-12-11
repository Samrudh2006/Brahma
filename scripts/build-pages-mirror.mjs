#!/usr/bin/env node
/**
 * Finish the GitHub Pages mirror build of the BRAHMA frontend.
 *
 * `vite build` with VITE_BASE=/Brahma/ already rewrites everything it can see:
 * the entry script, the stylesheets, the icons and the manifest named in
 * index.html. What it cannot see is a path written as a plain string in app
 * code, and this app has 29 of those: portraits and backgrounds built as
 * '/assets/identities/...' in src/data/identities.js, src/components/ChatView.jsx,
 * SplashScreen.jsx, soundEffects.js and src/styles/index.css. On the live host
 * they resolve; under a /Brahma/ base they 404 and the UI shows broken images.
 *
 * So this script rewrites those strings in the built bundle, copies the shell
 * to 404.html so deep links resolve, and then fails the build if any
 * root-absolute path to a public asset survives. A mirror that publishes with
 * broken images is worse than no mirror, because it looks like the app is
 * broken rather than that the host is.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, copyFileSync, existsSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(repoRoot, "dist");
const BASE = process.env.MIRROR_BASE || "/Brahma";

if (!existsSync(join(dist, "index.html"))) {
  console.error("dist/index.html is missing: run `vite build` first");
  process.exit(1);
}

const PUBLIC_DIRS = ["assets", "icons", "fonts", "images", "videos"];
let rewritten = 0;

function fixStrings(text) {
  // "…/assets/…", '…/assets/…', `…/assets/…` and url(/assets/…)
  let out = text.replace(
    /(["'`(])\/(assets|icons|fonts|images|videos)\//g,
    (m, quote, dir) => {
      if (text.slice(m.length - 1) === "/" && false) return m;
      rewritten++;
      return `${quote}${BASE}/${dir}/`;
    }
  );
  // The manifest and the service worker are single files at the site root, not
  // directories, so they need their own rewrite: /manifest.json 404s under
  // /Brahma/ and the PWA never installs.
  out = out.replace(/(["'`(])\/(manifest\.json|sw\.js)/g, (m, quote, file) => {
    rewritten++;
    return `${quote}${BASE}/${file}`;
  });
  return out;
}

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) { walk(abs); continue; }
    const ext = extname(name).toLowerCase();
    if (![".js", ".css", ".html"].includes(ext)) continue;
    const before = readFileSync(abs, "utf8");
    const after = fixStrings(before);
    if (after !== before) writeFileSync(abs, after);
  }
}
walk(dist);

copyFileSync(join(dist, "index.html"), join(dist, "404.html"));
writeFileSync(join(dist, ".nojekyll"), "");

// ─── verify ────────────────────────────────────────────────────────────────
const problems = [];
function check(dir) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) { check(abs); continue; }
    const ext = extname(name).toLowerCase();
    if (![".js", ".css", ".html"].includes(ext)) continue;
    const text = readFileSync(abs, "utf8");
    const re = new RegExp(`["'\`(]/(${PUBLIC_DIRS.join("|")})/`, "g");
    for (const m of text.matchAll(re)) {
      problems.push(`${abs.slice(dist.length + 1)}: ${m[0]}`);
    }
  }
}
check(dist);

const html = readFileSync(join(dist, "index.html"), "utf8");
if (!html.includes(`${BASE}/assets/`)) problems.push("index.html does not reference the mirror base");
// The entry is no longer the only index-*.js file now that vendor code is
// split into its own chunks, so scan every one of them for the backend host.
const apiHost = readdirSync(join(dist, "assets"))
  .filter((f) => f.startsWith("index-") && f.endsWith(".js"))
  .map((f) => readFileSync(join(dist, "assets", f), "utf8"))
  .join("\n");
if (!apiHost.includes("brahma-ai-hmcd.onrender.com")) problems.push("bundle has no absolute backend host: VITE_API_URL was not set at build time");

console.log(`rewrote ${rewritten} public-asset strings to ${BASE}/`);
if (problems.length) {
  console.error(`MIRROR CHECK FAILED (${problems.length}):`);
  for (const p of problems.slice(0, 12)) console.error("  " + p);
  process.exit(1);
}
console.log("mirror check passed: no root-absolute public paths, backend host present");
