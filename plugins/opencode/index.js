// MemStack for OpenCode. Copyright © 2026 MemStack. All rights reserved.
// Brings in About and the notes relevant to each message, and saves the conversation as it goes, turn by turn.
// Tools (mem_find / mem_save) come from MemStack's MCP server (`mem setup opencode`).
// Needs `mem login` (or MEMSTACK_API_KEY); without it the plugin says how to log in and does nothing.
// The work is done by hook.mjs, the same core `mem hook` runs for every agent (copied from packages/cli/bin).
// OpenCode 2 runs `setup` (its plugin format: a default export with an id); OpenCode 1 runs `server`.
import { capturing, login, NOT_LOGGED_IN, promptContext, realmFor, send, spool, startContext } from "./hook.mjs";

/** A message's own text: no synthetic parts (our injections), no ignored parts, no tool output. */
export const textOf = (parts) => parts.filter((p) => p.type === "text" && !p.synthetic && !p.ignored).map((p) => p.text).join("\n").trim();

/** An OpenCode 2 session message as a turn to save: a user's text, or an assistant's text parts (no reasoning, no tools). */
const turnOf = (m) => m.type === "user" ? { id: m.id, role: "user", text: (m.text ?? "").trim() }
  : m.type === "assistant" ? { id: m.id, role: "assistant", text: (m.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n").trim() }
  : null;

/** OpenCode 2. Every model request gets About (once fetched per session) in its system part, and each prompt's notes on
 *  that prompt's own user message, the same way in every request: the earlier part of a conversation stays identical, so
 *  provider prompt caching keeps working, and notes stay with the message they came for, as in OpenCode 1. Nothing is
 *  added to the stored conversation. Going idle saves the new turns; compaction and deletion send the rest. */
async function setup(ctx) {
  const auth = login();
  if (!auth) { console.warn(NOT_LOGGED_IN); return; }
  const where = realmFor(ctx.location.directory), { realm } = where;
  const about = new Map(), notes = new Map(); // sessionID → About text; sessionID → Map(messageID → notes)

  await ctx.session.hook("prompt", async ({ sessionID, messageID, prompt }) => {
    const text = prompt?.text?.trim();
    if (!text) return;
    try {
      if (!about.has(sessionID)) about.set(sessionID, await startContext(auth, realm, null, "opencode", sessionID, where.sources));
      const found = await promptContext(auth, realm, "opencode", sessionID, text);
      if (found) notes.set(sessionID, (notes.get(sessionID) ?? new Map()).set(messageID, found));
    } catch { /* memory is a bonus: never fail the user's message */ }
  });
  await ctx.session.hook("context", (request) => {
    const top = about.get(request.sessionID);
    if (top) request.system.push({ type: "text", text: top });
    const mine = notes.get(request.sessionID);
    if (!mine?.size) return;
    const users = request.messages.filter((m) => m.role === "user"), last = [...mine.keys()].at(-1);
    for (const [messageID, text] of mine) {
      const target = users.find((m) => m.id === messageID) ?? (messageID === last ? users.at(-1) : undefined); // no ids: the latest prompt's notes on the latest message
      if (!target) continue;
      try { target.content.push({ type: "text", text }); } catch { request.system.push({ type: "text", text }); }
    }
  });

  const save = async (sessionID, force) => {
    if (!capturing(where)) return;
    try {
      if (!force) spool("opencode", sessionID, (await ctx.session.context({ sessionID })).map(turnOf).filter(Boolean));
      await send(auth, realm, "opencode", sessionID, { force, repoId: where.repoId });
    } catch { /* kept in the spool; sent on the next idle */ }
  };
  // not awaited: the session goes idle (or compacts) at once, and the save runs beside it
  await ctx.session.hook("experimental.idle", ({ sessionID }) => { void save(sessionID, false); });
  await ctx.session.hook("compaction", ({ sessionID }) => { void save(sessionID, true); });
  const stop = new AbortController();
  void (async () => {
    try { for await (const event of ctx.event.subscribe({ signal: stop.signal })) if (event.type === "session.deleted") void save(event.data.sessionID, true); }
    catch { /* unsubscribed on unload */ }
  })();
  return () => stop.abort();
}

/** OpenCode 1: injects into each message as a synthetic part and saves on session events. */
async function server({ client, directory }) {
  const auth = login();
  if (!auth) {
    await client?.app?.log?.({ body: { service: "mem", level: "warn", message: NOT_LOGGED_IN } }).catch(() => {});
    return {};
  }
  const where = realmFor(directory), { realm } = where;
  const started = new Set(); // sessions that already got About

  return {
    "chat.message": async (input, output) => {
      const prompt = textOf(output.parts);
      if (!prompt) return;
      const blocks = [];
      try {
        if (!started.has(input.sessionID)) {
          started.add(input.sessionID);
          blocks.push(await startContext(auth, realm, null, "opencode", input.sessionID, where.sources));
        }
        const notes = await promptContext(auth, realm, "opencode", input.sessionID, prompt);
        if (notes) blocks.push(notes);
      } catch { /* memory is a bonus: never fail the user's message */ }
      if (blocks.length) {
        output.parts.push({ id: `prt_recall_${Date.now()}`, sessionID: input.sessionID, messageID: output.message.id, type: "text", text: blocks.join("\n\n"), synthetic: true });
      }
    },

    event: async ({ event }) => {
      const id = event.properties?.sessionID ?? event.properties?.info?.id;
      if (!id || !capturing(where) || !["session.idle", "session.compacted", "session.deleted"].includes(event.type)) return;
      try {
        if (event.type === "session.idle") {
          const { data } = await client.session.messages({ path: { id } });
          spool("opencode", id, (data ?? []).map(({ info, parts }) => ({ id: info.id, role: info.role === "user" ? "user" : "assistant", text: textOf(parts) })));
        }
        await send(auth, realm, "opencode", id, { force: event.type !== "session.idle", repoId: where.repoId }); // compaction or deletion: send the rest now
      } catch { /* kept in the spool; sent on the next idle */ }
    },
  };
}

/** One default export for both: OpenCode 2 needs an id and setup, OpenCode 1 (1.18.29 and newer) runs server. */
export default { id: "memstack.mem", setup, server };
