#!/usr/bin/env node
// MemStack for Claude Code. Copyright © 2026 MemStack. All rights reserved.
// Run by the plugin's hooks: `node mem.mjs <start|prompt|turn_end|compact|end>` with the hook's JSON on stdin, and by
// /mem:pause: `node mem.mjs pause [hours|off]`, by /mterra: `node mem.mjs terra <question>` (or `terra show <id>`), and by
// /mfeed: `node mem.mjs feed [manifest | folder …] [--dry-run] [--dev] [--max-new N]` (MemStack Feed).
// The work is done by hook.mjs, the same core `mem hook` runs for every agent (copied from packages/cli/bin).
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { login, NOT_LOGGED_IN, pause, runHook } from "./hook.mjs";

const [mode, arg] = process.argv.slice(2);
if (mode === "terra") {
  process.exitCode = await terra(process.argv.slice(3));
} else if (mode === "feed") {
  process.exitCode = await feed(process.argv.slice(3));
} else if (mode === "pause") {
  const off = /^(off|resume|0)$/i.test(arg ?? ""), hours = Number(arg || 1);
  const until = pause(off ? 0 : hours > 0 ? hours : 1);
  console.log(until ? `MemStack capture is paused on this machine until ${new Date(until).toLocaleString()}. Find still works. /mem:pause off resumes it.` : "MemStack capture resumed.");
} else {
  await runHook("claude-code", mode);
}

/** Calls the MemStack API with the saved login; an error response throws its message and code. A function declaration:
 *  the commands above run before any const below is set. */
function client(auth, timeoutMs = 30_000) {
  return async (method, path, body) => {
  const res = await fetch(`${auth.base}${path}`, { method, headers: { authorization: `Bearer ${auth.key}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${data.error ?? `HTTP ${res.status}`}${data.code ? ` [${data.code}]` : ""}`);
  return data;
  };
}

/** MemStack Feed from Claude Code: every dependency's docs of the project's manifests into Context (--dry-run: where
 *  they are, nothing added). With no path, the manifests in the current folder. */
async function feed(args) {
  const auth = login();
  if (!auth) { console.log(NOT_LOGGED_IN); return 1; }
  const flags = { dryRun: false, dev: false, maxNew: null }, paths = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--dry-run") flags.dryRun = true;
    else if (a === "--dev") flags.dev = true;
    else if (a === "--max-new" && /^\d+$/.test(args[i + 1] ?? "")) flags.maxNew = Number(args[++i]);
    else if (a.startsWith("--")) { console.log(`Unknown option ${a}. Usage: /mfeed [manifest | folder] [--dry-run] [--dev] [--max-new N]`); return 1; }
    else paths.push(a);
  }
  const MANIFESTS = ["package.json", "requirements.txt", "pyproject.toml", "Cargo.toml", "go.mod", "Gemfile"];
  const inFolder = (dir) => MANIFESTS.map((n) => join(dir, n)).filter((f) => existsSync(f));
  const files = [];
  for (const p of paths.length ? paths : [process.cwd()]) {
    const abs = resolve(p);
    if (!existsSync(abs)) { console.log(`${abs} does not exist.`); return 1; }
    files.push(...(statSync(abs).isDirectory() ? inFolder(abs) : [abs]));
  }
  if (!files.length) { console.log(`No manifest found (${MANIFESTS.join(", ")}). Name one: /mfeed path/to/package.json`); return 1; }
  const api = client(auth, 300_000); // a large manifest means many registry lookups
  let failed = false;
  for (const file of files) {
    const body = { manifest: readFileSync(file, "utf8"), filename: basename(file), includeDev: flags.dev, ...(flags.maxNew != null ? { maxNewIndexes: flags.maxNew } : {}) };
    try {
      if (flags.dryRun) {
        const r = await api("POST", "/v1/context/feed/analyze", body);
        console.log(`${file}: ${r.mappings.length} dependencies read (${r.totalDependencies} listed)`);
        for (const m of r.mappings) console.log(m.docsUrl ? `- ${m.name}: ${m.docsUrl} (${m.mappingSource})` : `- ${m.name}: no documentation found`);
        continue;
      }
      const r = await api("POST", "/v1/context/feed", body);
      const s = r.summary;
      console.log(`${file}: ${s.instantAccess} ready now, ${s.waitForIndexing} already indexing, ${s.startedIndexing} indexing started, ${s.notFound} no docs found, ${s.errors} failed, ${s.skipped} skipped`);
      const label = { instantAccess: "ready", waitForIndexing: "indexing", startedIndexing: "indexing started", notFound: "no docs found", errors: "failed", skipped: "skipped" };
      for (const [k, list] of Object.entries(r.results)) for (const x of list) console.log(`- ${x.name}: ${label[k]}${x.docsUrl ? ` (${x.docsUrl})` : ""}${k === "errors" || k === "skipped" ? `: ${x.message}` : ""}`);
    } catch (err) {
      console.log(`MemStack Feed failed for ${file}: ${err.message}`);
      failed = true;
    }
  }
  if (!flags.dryRun) console.log(`\nConsole: ${auth.base}/console#context/sources`);
  return failed ? 1 : 0;
}

/** MemStack Terra from Claude Code: starts research (or follows `show <id>`), prints each step, then the cited report. */
async function terra(args) {
  const auth = login();
  if (!auth) { console.log(NOT_LOGGED_IN); return 1; }
  const api = client(auth);
  try {
    const show = args[0] === "show" && /^ter_[A-Za-z0-9]+$/.test(args[1] ?? "") && args.length === 2;
    const query = args.join(" ").trim();
    if (!show && !query) { console.log("Usage: /mterra <research question>"); return 1; }
    const id = show ? args[1] : (await api("POST", "/v1/terra", { query })).run.id;
    let after = 0, run;
    for (;;) {
      const r = await api("GET", `/v1/terra/${id}?after=${after}`);
      run = r.run;
      for (const e of r.events) {
        after = e.seq;
        if (e.type === "start") console.log(`MemStack Terra ${id}\nQuestion: ${e.query}\n`);
        else if (e.type === "tool") console.log(`- ${e.tool} ${JSON.stringify(e.args ?? {}).slice(0, 160)}${e.reason ? ` (${e.reason})` : ""}`);
        else if (e.type === "result") console.log(`  ${e.ok ? "ok" : "failed"}: ${e.summary || ""}`);
        else if (e.type === "finish") console.log(`- finish: ${e.summary}`);
        else if (e.type === "error") console.log(`Error: ${e.message}`);
        else if (e.type === "cancelled") console.log("Cancelled.");
      }
      if (["completed", "failed", "cancelled"].includes(run.status)) break;
      await new Promise((ok) => setTimeout(ok, 2000));
    }
    if (run.status !== "completed") return run.status === "failed" ? 1 : 0;
    console.log(`\n## Report\n\n${run.report}\n\n## References`);
    for (const ref of run.references) console.log(`[${ref.n}] ${ref.kind === "web" ? ref.url : `${ref.source?.name} · ${ref.path}${ref.lines ? `:${ref.lines[0]}-${ref.lines[1]}` : ""}${ref.url ? ` (${ref.url})` : ""}`}${ref.cited ? "" : " (read, not cited)"}`);
    console.log(`\n${(run.durationMs / 1000).toFixed(1)} s, ${run.step} steps, ${run.credits} Sync credits. Console: ${auth.base}/console#context/terra/${id}`);
    return 0;
  } catch (err) {
    console.log(`MemStack Terra failed: ${err.message}`);
    return 1;
  }
}
