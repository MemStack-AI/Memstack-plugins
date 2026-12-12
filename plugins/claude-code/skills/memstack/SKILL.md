---
name: memstack
description: Use MemStack, this project's hosted long-term memory, through its API or MCP tools: save facts, find them, read About, correct or remove notes, and work with realms. Use when asked to remember something, recall earlier work or decisions, or call the MemStack API.
---

# MemStack

> Long-term memory for AI agents. Save what an agent learns, find it in milliseconds,
> and let newer facts supersede older ones. Hosted API, MCP server, CLI and TypeScript SDK.
> MemStack is proprietary software, developed and maintained by the MemStack team.

Base URL: https://memstack.nidonic.online
Auth: send `Authorization: Bearer rc_...` (or `X-API-Key: rc_...`) on every request.
Get a key: a human signs up at https://memstack.nidonic.online/console (email code or Google), then creates one under Agents & setup → API keys,
or installs `npm install -g @memstackai/memstack` and runs `mem login` (opens the browser; the machine gets its own key;
`mem login --device` on a machine with no browser: approve the code it shows at https://memstack.nidonic.online/console#device).
TypeScript: npm install @memstackai/sdk
OpenAPI 3.1: https://memstack.nidonic.online/v1/openapi.json (generate a client in any language from it).

## Concepts

- realm: a hard isolation boundary in the URL path (one per user, tenant or project).
  Pattern ^[a-zA-Z0-9_:-]+$, max 100 chars, case-sensitive. There is no create call: the first save creates it,
  so a typo makes a new, empty realm (reads of a realm never saved to return 404). Every organization has a
  realm named "default" that can't be deleted. Use ":" for hierarchy (org:acme:user:42); MemStack doesn't parse it.
- file: text you save. It is split into pieces, embedded and findable within seconds.
- note: a fact taken from a file. When a newer note contradicts an older one, it supersedes it:
  the newer note becomes the latest version and the older one is kept as history.
- about: a realm's core facts (stable) and changing facts (recent), ready to put in a prompt.
- sync: a background step that decides which notes supersede or repeat others, and adds at most two
  inferred notes (isInference, "derives" connections) that several notes imply together. On paid plans it
  first rewrites a conversation's notes from its turns (the rule notes they replace are forgotten).
  "continuous" (default) batches it per realm; "instant" (paid plans) runs it right away for one file.
- expiry: a note that states its end ("in Tokyo until Friday", "valid until 2026-12-01") is forgotten
  after it (reason "expired"); metadata.expiresAt on a file sets it for every note of that file.

## Endpoints

POST   /v1/realms/{realm}/file                   {"content": "...", "metadata": {...}, "externalId": "...", "sync": "continuous"|"instant"}  -> 202 {id, status}
POST   /v1/realms/{realm}/files                  {"documents": ["...", {...}]}  (up to 100; per-item errors)
GET    /v1/realms/{realm}/files                  ?page=1&limit=20
GET    /v1/realms/{realm}/files/{id}             ?include=chunks,memories  -> status: queued|extracting|chunking|embedding|done|failed
DELETE /v1/realms/{realm}/files/{id}
POST   /v1/realms/{realm}/find                   {"q": "...", "limit": 10, "mode": "hybrid"|"notes"|"pieces"}
                                                 optional: "asOf", "from", "to", "referenceDate" (dates), "order": "chronological",
                                                 "temporal": false (the original Find only); see Time below;
                                                 "include": {"related": true} adds each note's Connections (one hop, at most 5)
                                                 "filepath": "docs/" only files under that path, and their notes
                                                 "filter": metadata match, {"key", "op"?: eq|ne|in|nin|gt|gte|lt|lte|exists|contains|ncontains|has, "value"}
                                                 combined with {"and": [...]}, {"or": [...]}, {"not": {...}}
GET    /v1/realms/{realm}/timeline               events oldest first  ?from=&to=&q=&event=&limit=  with their connections
GET    /v1/realms/{realm}/about                  ?filter=<JSON filter>; Accept: text/markdown gives MEMSTACK.md
GET    /v1/realms/{realm}/notes                  notes newest first  ?limit=20&cursor=<next_cursor>&includeHistory=true&filter=<JSON filter>
GET    /v1/realms/{realm}/notes/{id}/history     every version of a note, oldest first
PATCH  /v1/realms/{realm}/notes/{id}             {"text", "metadata"?}: a new version (If-Match: <version> gives 409 if it changed)
POST   /v1/realms/{realm}/notes/{id}/feedback    {"kind": "wrong" (removes it) | "not_useful" (ranks it lower) | "useful"}
PATCH  /v1/realms/{realm}/files/{id}             {"title"?, "filepath"?, "metadata"?}: labels only, carried to the file's notes
GET    /v1/realms/{realm}/sync/runs              what Sync did: step, model, tokens, decisions (note ids), never text
POST   /v1/realms/{realm}/notes/{id}/pin         {"core": true|false}: put a note in About's core facts, or take it out
GET    /v1/realms/{realm}/inferences             ?status=pending|approved|declined  notes Sync inferred, with what they rest on
POST   /v1/realms/{realm}/inferences/{id}/{approve|decline|undo}   decline removes it; undo returns it to pending
GET    /v1/realms/{realm}/export                 the realm as JSON Lines (realm, about, note versions, connections, files)
Webhooks (added in the console, Integrations): POST {"type": "file.done"|"file.failed"|"sync.done"|"usage.alert", "timestamp",
"data": {ids and counts, never text}} signed with Standard Webhooks headers (webhook-id, webhook-timestamp,
webhook-signature: v1,<base64 HMAC-SHA256 of "<id>.<timestamp>.<body>" keyed with the base64 part of the whsec_ secret>).
Failed deliveries are retried with backoff. An org-wide API key can manage webhooks too (Zapier, n8n triggers).
POST   /v1/realms/{realm}/notes/remove           {"ids": [...]} or {"query": "..."} (a query previews: "dryRun": false removes)
                                                 "scope": "chain" (default: every version of the note) | "version" (only it)
POST   /v1/realms/{realm}/sync                   run sync for the realm now
GET    /v1/realms/{realm}/explorer               File Explorer: the realm as Markdown files
GET    /v1/realms/{realm}/explorer/{path}        MEMSTACK.md, index.md, sync-log.md, notes/<id>.md, files/<id>.md

POST   /v1/realms/{realm}/turn                   {"text", "speaker": "user"|"agent", "agent"?, "externalId"?}  -> {worthy, reason, fileId}
                                                 a turn with no lasting fact is saved as pieces only: findable, but no note
GET    /v1/realms/{realm}/members                a combined realm's members; PUT {"members": [names]} (console session) makes one:
                                                 Find and the graph read the members live, never copied; saving to it is refused
GET    /v1/realms/{realm}/conflicts              notes that disagree; on a combined realm, across its members (each names its realm)
Telegram capture (a bot per realm) is coming soon.

Bring memories from ChatGPT or Claude: paste this into that assistant, then save its answer with mem_save (or
POST /file with "externalId": "import:chatgpt" so a later import replaces it):
  "List everything you remember about me: who I am, my work, projects, preferences, decisions and the people I work with.
   One fact per line, each a complete sentence that makes sense on its own, with dates where you know them. No commentary."
GET    /v1/realms                                your realms  ?page=1&limit=20&q=<part of a name> (all of them without page/limit)
GET    /v1/realms/{realm}                        one realm: counts, context, system  -> 404 before its first save
PATCH  /v1/realms/{realm}                        {"context": "what this realm is about" (≤ 1500) | null}  guides Sync
DELETE /v1/realms/{realm}                        console session, owner only: delete it and everything in it
DELETE /v1/realms/{realm}?moveTo={other}         merge: move everything into {other} (made if needed), then remove {realm}
                                                 (kept, empty, if it is "default" or a key/integration uses it)  -> 202 {operationId, kept}
GET    /v1/operations/{operationId}              a move's status: queued|running|done|failed
GET    /v1/usage                                 usage and limits for the key's organization
GET    /v1/plans                                 public plan limits
GET    /v1/organization                          your organization (PATCH {"name"} with a session)
POST   /v1/organization/invites              {"email", "realms": [{"realm", "access": "read"|"write"}]}: console owner; the person joins
                                                 by signing in as that email and can use only those realms (GET lists, DELETE …/{id} cancels)
PUT    /v1/organization/members/{id}/realms     {"realms": [...]}: a member's realms, replaced; DELETE /v1/organization/members/{id} removes them

Find results: {"results": [{"id", "type": "memory" (a note) | "chunk" (a piece), "text", "score", "document_id", "speaker", ...}]}
"speaker" is "user" or "assistant" for a note taken from a conversation, else null. On a count or list question ("how many…",
"all the…") what only the assistant said comes separately as "suggestions" (same shape), with "suggestions_note": not the user's own facts.
"inferred": true marks a note Sync concluded from other notes (nobody said it); treat it as a guess, not a fact.
Add "explain": true to see each result's score parts: "vector" (semantic match) and "lexical" (keyword match), blended and
capped at 1, times "nudge" (preference, repeated-source and assistant adjustments on notes).
Field names in responses are stable: "namespace" is the realm, "memories" are notes, "documents" are files,
"chunks" are pieces, "static"/"dynamic" are core/changing facts.

## Time

Save reads dates without a model: explicit ("on November 10", "March 2025", "2025-11-10"), ranges ("from March to June
2024"), and relative ("yesterday", "three months ago", "last Friday"), which count from when it was said: the file's
documentDate (send it for imported conversations; metadata.timezone sets the calendar), else the time of the save. What it
can't pin down ("on 03/04", a yearless date with nothing to anchor it) stays unresolved; nothing is guessed. Each note can
carry occurredAt (when it happened), validFrom/validUntil (when it was true; a superseded note keeps its history),
saidAt, a precision (exact/day/month/year/approximate) and a source. Habits ("every Monday") get no single date. Notes are
connected as supersedes, before (explicit wording or "two weeks after the launch"), during, same_event, caused_by (explicit
wording only) and conflicts (a once-only event given two dates).
A Find question about time also returns "temporal": {intent, computed: {status: answered|missing|ambiguous|conflict, answer,
value, unit, days, exact, min, max, convention, evidence}, timeline, evidence (each with score parts), conflicts, unresolved}.
Intents: current, historical, when, elapsed ("how long ago"), between, span ("how long did it last"), order, change, range.
Durations are elapsed days between the dates (inclusive when the question says so); months and years are calendar months;
an imprecise date gives an estimate with min/max. Find still never calls a model.

Compatibility: earlier paths still work and behave the same: /v1/namespaces/{ns}/document(s), /search,
/profile, /memories/forget, /tree, /file/{path}; and the fields customId, dreaming ("dynamic"), searchMode.

## Errors

Every error is JSON: {"error": "message", "code": "machine_code"}.
- 401 unauthorized: missing or invalid key.
- 402 plan_limit: monthly plan limit reached; body has "plan_limit" and a Retry-After header.
- 429 rate_limited: too many requests this minute; respect Retry-After.
- 400 invalid_request: the body failed validation.

## MCP

Endpoint: https://memstack.nidonic.online/mcp (Streamable HTTP, protocol 2025-06-18), same Bearer key, or OAuth 2.1: a client without a key
gets 401 with WWW-Authenticate pointing at https://memstack.nidonic.online/.well-known/oauth-protected-resource, registers itself
(/oauth/register), sends the person to consent in the console (PKCE S256), and receives an rc_ key as its access token.
At consent the person picks one realm or all, and Read & write or Read only (a read-only key lists only the tools that
read and gets 403 on any write); the owner changes it later in Console → Agents (PATCH /v1/orgs/{org}/keys/{id} {"readOnly"}).
Tools: mem_save {content, realm?, metadata?, externalId?, type?}, mem_find {query, realm?, limit?, mode? = hybrid|notes|pieces, threshold?, filter?},
mem_about {realm?}, mem_edit {id, text, realm?} (a new version), mem_files {path?, realm?} (list a folder or read a file), mem_remove {ids? | query? | fileIds?, realm?, dryRun? = true, scope?},
mem_notes {realm?, limit?},
mem_graph {query?, realm?, limit?} (notes, their versions and what supersedes what).
Context tools (organization-wide, no realm): mem_search {query, sources?, scope?, includeDatasets?, limit?}, mem_sources {library?, query?},
mem_tree {source, path?}, mem_read {source, path, lineStart?, lineEnd?}, mem_grep {source, pattern, path?, fixedString?}, mem_index {url, type?, maxFiles?}.
Local MCP server signed in with the CLI login: mem mcp (or: mem setup <agent>, see Plugins).

## CLI

Install: npm install -g @memstackai/memstack (the mem command, plus the SDK)
Sign in: mem login (opens the browser; the machine gets its own key). mem login --key rc_... works without a browser.
Every command except login, doctor and pause is refused until you are signed in, or MEMSTACK_API_KEY is set.
The realm is, in order: --realm, a .memstack.json (written by mem connect) in the folder or a parent up to the repository root,
MEMSTACK_REALM, then repo_<repository>__<id>: the id is the first 16 hex of sha256 of the git remote (of "path:<folder>" without one).
Every command takes --json for scripts.

mem login | logout            sign in or out on this machine
mem status                    the key, server, plan and realm in use, and this month's usage
mem connect [realm]           link this folder to a realm; without a realm, show the link
mem realms                    your realms with note and file counts
mem save <text>               save text; or --file <path>, --url <url>, or pipe text in; --wait until findable
mem find <query>              find notes and file pieces (--limit)
mem about                     the realm's core facts and changing facts
mem remove <query>            shows matching notes, asks, then removes them (--yes skips the question)
mem files [id]                list files, or show one with its notes
mem files rm <id>             delete a file
mem sync                      run Sync now
mem setup <agent>             connect an agent: claude, codex, gemini, qwen, factory, opencode, cline, amp, cursor, copilot,
                                 devin (Windsurf) or kiro (MCP server + capture hooks or plugin)
mem setup --all              every agent found on this machine
mem doctor                   login, realm, repo id, capture on/paused, each agent's hooks and last capture
mem pause [hours] | pause off  stop capture on this machine for a while (default 1 hour); Find keeps working
mem mcp                       MemStack's MCP server over stdio, using your login
mem explore [path]            File Explorer: the realm as files, or one file (e.g. MEMSTACK.md)

## Plugins

Source: https://github.com/MemStack-AI/Memstack-plugins/tree/main/plugins. Install and sign in first: npm install -g @memstackai/memstack, then mem login.
The plugins use that login (or MEMSTACK_API_KEY) and do nothing without it. MEMSTACK_BASE_URL=https://memstack.nidonic.online.
Every agent shares the realm "repo_<repository>__<id>" (a worktree uses its main repository's,
unless MEMSTACK_ISOLATE_WORKTREES=true); MEMSTACK_REALM overrides it. Notes in the older "project-<folder>" realm are still found.
Each one brings in About at session start and saves the conversation turn by turn (only new turns, appended to one file per
session, named "<agent>:<session id>"); most also add the notes relevant to each prompt.
- Claude Code: /plugin marketplace add MemStack-AI/Memstack-plugins, then /plugin install mem@memstack. Also /mem:pause.
- Codex, Gemini CLI, Qwen Code, Factory: mem setup codex|gemini|qwen|factory (Codex: approve the hooks once with /hooks).
- OpenCode, Cline, Amp: mem setup opencode|cline|amp installs their plugin.
- Cursor, Copilot: mem setup cursor|copilot. Their prompt hooks cannot add context, so the agent finds notes
  with the mem_find tool; optional rule for Cursor: plugins/cursor/mem.mdc → .cursor/rules/.
- Windsurf / Devin, Kiro: mem setup devin|kiro. Their hooks carry no reply, so only the user's prompts are saved.
- Or all at once: mem setup --all; then mem doctor.
- Chrome: load plugins/browser unpacked, then Settings → Sign in with MemStack; saves pages and selections, finds from the toolbar.
Saving never sends tool calls or tool output. <private>…</private> becomes [private], and likely secrets (provider tokens, rc_ keys,
*_KEY=, Bearer tokens, JWTs, private keys, URL passwords) are masked on the machine; the server masks tokens in captured turns again.
Stop saving with mem pause [hours], "save": false in a repository's .memstack.json, or MEMSTACK_SAVE=off.

## Integration recipe for a coding agent

1. Ask the human for an rc_ key (from https://memstack.nidonic.online/console). Read it from an env var, e.g. MEMSTACK_API_KEY. Never commit it.
2. Pick a realm per end user (e.g. "user_<id>").
3. After useful turns, save the text (POST /file). Do not wait for it; it becomes findable in seconds.
4. Before answering, find with the user's message and put the top results in the prompt.
5. Handle 402 and 429 by backing off; they are not bugs.

## Context

Context is outside knowledge beside your notes: documentation sites, GitHub repos and HuggingFace datasets, indexed once
and searched with vectors and full text (no model call). It never touches a realm or its notes.
- Public library: popular stacks (Next.js, React, Vue, Svelte, Angular, Astro, Supabase, Drizzle, Node.js, Deno, Bun, Hono,
  the AI SDK, FastAPI, Django, Flask, pandas, Docker, Cloudflare Workers, Expo, Laravel, Rails, Go and more), indexed by
  MemStack from their open-licensed docs and searchable by every organization. Adding one to your list is free.
- Your sources: anything you index is readable by your organization only. A source already in the library is added to
  your list instead of being indexed again. Indexing uses the files and pieces quota, like Save.
POST   /v1/context/search                        {"query": "...", "sources": ["nextjs"], "scope": "all"|"mine", "includeDatasets": false, "limit": 10}
         -> {results: [{source: {id, name, slug, library}, path, url, heading, lines: [start, end], score, text}],
             correctedQuery}   a word no searched source contains is corrected to the closest one ("middelwaer" -> "middleware");
                               correctedQuery is the query searched, or null when nothing changed
POST   /v1/context/sources                       {"url": "https://docs.acme.dev" | "owner/repo" | "github.com/o/r/tree/main/docs" | "huggingface.co/datasets/o/n", "maxFiles": 300}
                                                 datasets also take "config" and "split"; an older name without an owner ("squad") resolves to its current one
GET    /v1/context/sources                       your sources and the library sources on your list (status: queued|indexing|ready|failed)
GET    /v1/context/sources/{id}/tree             ?path=  the source's files ({id} may also be a slug such as nextjs, or the name)
GET    /v1/context/sources/{id}/read             ?path=&lineStart=&lineEnd=  one file or a line range
POST   /v1/context/sources/{id}/grep             {"pattern": "...", "fixedString": false, "caseSensitive": false, "path": "docs/"}  -> matches with line numbers
POST   /v1/context/sources/{id}/refresh · DELETE /v1/context/sources/{id}   re-index (changed files only) · delete (a library source: off your list)
GET    /v1/context/library                       ?q=&tag=  · POST|DELETE /v1/context/library/{id}/subscribe
GET    /v1/context/sources/{id}/dataset          ?config=&split=  a dataset's splits with row counts, columns with types and statistics
                                                 (lengths, ranges, most common values), its description and licence
GET    /v1/context/sources/{id}/rows             ?config=&split=&offset=&length=(≤100)  rows of the whole split; &search= full text, or
                                                 &where= (a DuckDB SQL condition, "col" = 'x') and &orderby= ("col" DESC), run by HuggingFace
Docs sites are read from llms.txt when they have one, else the sitemap, else by following links under the URL, honouring
robots.txt. Repos: text and code files of the branch (or folder). Datasets: text columns, up to 20,000 rows spread evenly
(long cells kept up to 20,000 characters); schema.md names the card, licence and every config and split. The console's
Context → Datasets page shows the whole split as a table with an agent that queries, counts and charts it (a model, metered
as Sync credits like the Playground; Context search itself never calls one).
A read-only key, or a key limited to realms, can search and read Context but not add sources.
CLI: mem search <query> · mem index <url> · mem sources [rm|refresh <source>] · mem library [query] · mem subscribe <slug>
     mem tree <source> [path] · mem read <source> <path> [--from N --to M] · mem grep <source> <pattern>
MCP: mem_search, mem_sources, mem_tree, mem_read, mem_grep, mem_index.

### MemStack Terra (research)

Terra answers a research question with a cited report. An agent (NVIDIA Nemotron 3 Ultra) searches, reads and greps your
Context sources and the public library, and reads web pages, for up to 16 steps, then writes the report. Each [n] in it
is a reference: a source file with its lines, or a web page. A run goes on in the background, at most 3 at a time per
organization; its model tokens are charged as Sync credits (a 16-step run measured about 85,000), and it stops when they
run out. Read-only and realm-limited keys cannot start one.
POST   /v1/terra                                 {"query": "...", "sources": ["nextjs", "src_..."]}   (sources optional: all of yours and the library)
         -> 202 {run, events}   402 plan_limit · 429 too_many_runs · 503 terra_unavailable
GET    /v1/terra/{id}                            ?after=<seq>  -> {run: {id, query, status: queued|running|completed|failed|cancelled,
                                                 phase: research|report, step, maxSteps, report, references: [{n, kind: file|web, source,
                                                 path, lines, url, title, cited}], error, credits, durationMs, ...},
                                                 events: [{seq, type: start|tool|result|finish|report|complete|error|cancelled, at, ...}]}
                                                 poll with the last seq seen; the report fills in while it is written
GET    /v1/terra                                 ?limit=  recent runs · POST /v1/terra/{id}/cancel · DELETE /v1/terra/{id}
CLI: mem terra "<question>" [--source <id>]... · mem terra list|show <id>|cancel <id>|rm <id>.
Claude Code: /mterra <question>. Console: Context → Terra research.

## Models

Find calls no model. Every model below is hosted by NVIDIA and runs on MemStack's side; you never need a model key.
- Embeddings: nvidia/nemotron-3.5-embed-1b (384 dimensions). Embeds every piece and note on Save, and the question on Find.
- Sync, reconciliation: nvidia/nemotron-3.5-lightning-30b-a3b. Decides which notes supersede, repeat, extend or conflict
  with others, and what they imply. Metered as Sync credits.
- Sync, writing (paid plans): nvidia/nemotron-3-ultra-550b-a55b. Rewrites a conversation's notes from its turns.
  On the free plan, rules write the notes instead.
- Playground (console): nvidia/nemotron-3.5-super-vl-120b-a12b by default, or moonshotai/kimi-k3.1-pro, metered as Sync
  credits. Or bring your own key for Anthropic, OpenAI, Google, NVIDIA or OpenRouter and any model id; the key is
  sent with each request and never stored.

## Facts

- Find never calls a language model; it combines semantic and keyword retrieval, so it stays fast and cheap.
- Sync uses a language model in the background to decide which notes supersede which and what they imply,
  and on paid plans to write a conversation's notes from its turns.
- Save splits compound sentences, versions explicit corrections and sets expiry without a model.
- Data is stored in MemStack's managed cloud. Hosted only; no self-hosted edition.
- Terms of Service: https://memstack.nidonic.online/terms. Privacy Policy: https://memstack.nidonic.online/privacy.

Copyright © 2026 MemStack. All rights reserved.
