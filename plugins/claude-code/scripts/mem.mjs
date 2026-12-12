#!/usr/bin/env node
// MemStack for Claude Code. Copyright © 2026 MemStack. All rights reserved.
// Run by the plugin's hooks: `node mem.mjs <start|prompt|turn_end|compact|end>` with the hook's JSON on stdin, and by
// /mem:pause: `node mem.mjs pause [hours|off]`, and by /mterra: `node mem.mjs terra <question>` (or `terra show <id>`).
// The work is done by hook.mjs, the same core `mem hook` runs for every agent (copied from packages/cli/bin).
import { login, NOT_LOGGED_IN, pause, runHook } from "./hook.mjs";

const [mode, arg] = process.argv.slice(2);
if (mode === "terra") {
  process.exitCode = await terra(process.argv.slice(3));
} else if (mode === "pause") {
  const off = /^(off|resume|0)$/i.test(arg ?? ""), hours = Number(arg || 1);
  const until = pause(off ? 0 : hours > 0 ? hours : 1);
  console.log(until ? `MemStack capture is paused on this machine until ${new Date(until).toLocaleString()}. Find still works. /mem:pause off resumes it.` : "MemStack capture resumed.");
} else {
  await runHook("claude-code", mode);
}

/** MemStack Terra from Claude Code: starts research (or follows `show <id>`), prints each step, then the cited report. */
async function terra(args) {
  const auth = login();
  if (!auth) { console.log(NOT_LOGGED_IN); return 1; }
  const api = async (method, path, body) => {
    const res = await fetch(`${auth.base}${path}`, { method, headers: { authorization: `Bearer ${auth.key}`, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${data.error ?? `HTTP ${res.status}`}${data.code ? ` [${data.code}]` : ""}`);
    return data;
  };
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
