#!/usr/bin/env node
// Copyright © 2026 MemStack. All rights reserved.
// MemStack's MCP server for Claude Code, Antigravity and every agent `mem setup` connects (copied to ~/.memstack/bin), over stdio: forwards each JSON-RPC line to <server>/mcp with the key from
// `mem login` (or MEMSTACK_API_KEY). Without a login it refuses to start, so the tools never appear unauthenticated.
import { createInterface } from "node:readline";
import { login, NOT_LOGGED_IN } from "./hook.mjs";

const auth = login();
if (!auth) { process.stderr.write(`${NOT_LOGGED_IN}\n`); process.exit(1); }
const url = `${(auth.base || "https://memstack.nidonic.online").replace(/\/+$/, "")}/mcp`;
const reply = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");
// A network failure before any answer (dropped socket, DNS blip) is retried twice, after 0.5 s and 1.5 s, instead of
// reaching the agent as a bare "fetch failed". Same policy as `mem mcp` in packages/cli.
async function fetchRetrying(target, init, waits = [500, 1500]) {
  for (let attempt = 0; ; attempt++) {
    try { return await fetch(target, init); }
    catch (err) {
      const code = err?.cause?.code || err?.code || err?.cause?.message || err?.message || "network error";
      if (attempt >= waits.length) throw new Error(`Couldn't reach MemStack (${code}) after ${attempt + 1} tries. Check the connection and try again.`);
      process.stderr.write(`mem: network error (${code}), retrying\n`);
      await new Promise((ok) => setTimeout(ok, waits[attempt]));
    }
  }
}

let session = null; // Mcp-Session-Id from initialize, sent back so MemStack knows which agent each call is from
for await (const line of createInterface({ input: process.stdin, terminal: false })) {
  if (!line.trim()) continue;
  let msg;
  try { msg = JSON.parse(line); } catch { reply({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); continue; }
  const wantsReply = msg.id !== undefined && msg.id !== null;
  fetchRetrying(url, { method: "POST", body: line, headers: { Authorization: `Bearer ${auth.key}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(session ? { "Mcp-Session-Id": session } : {}) } })
    .then(async (res) => {
      session = res.headers.get("mcp-session-id") ?? session;
      if (!wantsReply) return;
      if (res.status === 401) throw new Error("Your MemStack login is no longer valid. Run `mem login`.");
      const text = (await res.text()).trim();
      if (text.startsWith("{")) process.stdout.write(text + "\n"); else throw new Error(`MemStack returned HTTP ${res.status}`);
    })
    .catch((err) => { if (wantsReply) reply({ jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: err.message } }); });
}
