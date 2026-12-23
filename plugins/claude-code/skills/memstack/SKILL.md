---
name: memstack
description: Use MemStack, agentic search and memory for this project, through its API or MCP tools: save facts, find them, read About, correct or remove notes, work with realms, and search indexed docs and repos. Use when asked to remember something, recall earlier work or decisions, look something up in indexed docs, or call the MemStack API.
---

# MemStack

> Agentic search and memory: intelligence infrastructure for AI agents. Search docs, repos and the web,
> retrieve your own knowledge, and keep one memory every agent shares. Hosted API, MCP server, CLI and TypeScript SDK.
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
- about: a realm's core facts (stable) and changing facts (recent), ready to put in a prompt; also its notes by
  topic (Work, Projects, Preferences, Personal, or your own: each note joins the topic whose description it is
  nearest, no model), the ten newest per topic and the older ones rolled up into one line.
- reminders: "remind me Friday to send the deck" in a Save becomes a reminder; at that moment (9:00 when no time is
  said, metadata.timezone sets the zone) the reminder.due webhook fires, and About lists it for a day.
- a file re-saved with the same externalId whose old text is the start of the new one (a conversation sent whole
  each time) is processed and charged like an append: only the new end becomes pieces and notes.
- sync: a background step that decides which notes supersede or repeat others, and adds at most two
  inferred notes (isInference, "derives" connections) that several notes imply together. On paid plans it
  first rewrites a conversation's notes from its turns (the rule notes they replace are forgotten).
  "continuous" (default) batches it per realm; "instant" (paid plans) runs it right away for one file.
- expiry: a note that states its end ("in Tokyo until Friday", "valid until 2026-12-01") is forgotten
  after it (reason "expired"); metadata.expiresAt on a file sets it for every note of that file.

## Endpoints

POST   /v1/realms/{realm}/file                   {"content": "...", "metadata": {...}, "externalId": "...", "sync": "continuous"|"instant"}  -> 202 {id, status}
POST   /v1/realms/{realm}/files                  {"documents": ["...", {...}]}  (up to 100; per-item errors)
GET    /v1/realms/{realm}/files                  ?page=1&limit=20&q=<title or externalId>&status=done|processing|failed
GET    /v1/realms/{realm}/files/{id}             ?include=chunks,memories  -> status: queued|extracting|chunking|embedding|done|failed
DELETE /v1/realms/{realm}/files/{id}
POST   /v1/realms/{realm}/find                   {"q": "...", "limit": 10, "mode": "hybrid"|"notes"|"pieces"}
                                                 optional: "asOf", "from", "to", "referenceDate" (dates), "order": "chronological",
                                                 "temporal": false (the original Find only); see Time below;
                                                 "include": {"related": true} adds each note's Connections (one hop, at most 5)
                                                 "filepath": "docs/" only files under that path, and their notes
                                                 "agent": "codex" only what keys made for that agent saved (Console → Agents)
                                                 "session": "<externalId or metadata.session>" only one conversation
                                                 "filter": metadata match, {"key", "op"?: eq|ne|in|nin|gt|gte|lt|lte|exists|contains|ncontains|has, "value"}
                                                 combined with {"and": [...]}, {"or": [...]}, {"not": {...}}
                                                 "rerank": "order" (re-score by query words) | "aggregate" (also join a file's
                                                 neighbouring pieces into one result) | "none"; "minRelevance": 0-1 of the best score;
                                                 "rewriteQuery": true also tries words this realm learned for what you typed (in
                                                 "rewrites"); "abstain": true returns no results when nothing is relevant.
                                                 Every answer says "no_match": true|false
GET    /v1/realms/{realm}/timeline               events oldest first  ?from=&to=&q=&event=&limit=  with their connections
GET    /v1/realms/{realm}/about                  ?filter=<JSON filter>; Accept: text/markdown gives MEMSTACK.md; adds "topics" and "reminders"
                                                 ?topic=<name>: one topic's group {name, count, notes, rollup}
GET    /v1/realms/{realm}/about/topics           the realm's topics and its organization's; POST {"name", "description",
                                                 "organization"?: true (every realm; a whole-org key)}; DELETE …/topics/{id}
GET    /v1/realms/{realm}/reminders              pending soonest first, then those fired in the last day (?all=true: every one);
                                                 DELETE …/reminders/{id}
GET    /v1/realms/{realm}/notes                  notes newest first  ?limit=20&cursor=<next_cursor>&includeHistory=true&filter=<JSON filter>
GET    /v1/realms/{realm}/notes/{id}/history     every version of a note, oldest first
PATCH  /v1/realms/{realm}/notes/{id}             {"text", "metadata"?}: a new version (If-Match: <version> gives 409 if it changed)
POST   /v1/realms/{realm}/notes/{id}/feedback    {"kind": "wrong" (removes it) | "not_useful" (ranks it lower) | "useful"
                                                 | "helped" | "failed" (an agent's outcome: ±5 % in Find each, within ±15 %)}
POST   /v1/realms/{realm}/notes/{id}/verify      the note still holds: clears needsRefresh (a changing fact unchanged for 180 days)
PATCH  /v1/realms/{realm}/files/{id}             {"title"?, "filepath"?, "metadata"?}: labels only, carried to the file's notes
GET    /v1/realms/{realm}/sync/runs              what Sync did: step, model, tokens, decisions (note ids), never text
POST   /v1/realms/{realm}/notes/{id}/pin         {"core": true|false}: put a note in About's core facts, or take it out
GET    /v1/realms/{realm}/inferences             ?status=pending|approved|declined  notes Sync inferred, with what they rest on
POST   /v1/realms/{realm}/inferences/{id}/{approve|decline|undo}   decline removes it; undo returns it to pending
GET    /v1/realms/{realm}/export                 the realm as JSON Lines (realm, about, note versions, connections, files)
Webhooks (added in the console, Integrations): POST {"type": "file.done"|"file.failed"|"sync.done"|"usage.alert"|"reminder.due",
"timestamp", "data": {ids and counts, never text; reminder.due alone carries the reminder's own words}} signed with Standard Webhooks headers (webhook-id, webhook-timestamp,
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
POST   /v1/realms/{realm}/conflicts/{id}/resolve {"keep": <one note's id> | "both"}: the other becomes its earlier version
Telegram capture (a bot per realm) is coming soon.

Bring memories from ChatGPT or Claude: paste this into that assistant, then save its answer with mem_save (or
POST /file with "externalId": "import:chatgpt" so a later import replaces it):
  "List everything you remember about me: who I am, my work, projects, preferences, decisions and the people I work with.
   One fact per line, each a complete sentence that makes sense on its own, with dates where you know them. No commentary."
GET    /v1/realms                                your realms  ?page=1&limit=20&q=<part of a name> (all of them without page/limit)
GET    /v1/realms/{realm}                        one realm: counts, context, system  -> 404 before its first save
PATCH  /v1/realms/{realm}                        {"context": "what this realm is about" (≤ 1500) | null}  guides Sync
                                                 {"secrets": "redact" (default) | "block" (422) | "off"}: credential-shaped text in a
                                                 Save, from a console session only; captured chat turns are always redacted
DELETE /v1/realms/{realm}                        console session, owner only: delete it and everything in it
DELETE /v1/realms/{realm}?moveTo={other}         merge: move everything into {other} (made if needed), then remove {realm}
                                                 (kept, empty, if it is "default" or a key/integration uses it)  -> 202 {operationId, kept}
GET    /v1/operations/{operationId}              a move's status: queued|running|done|failed
GET    /v1/usage                                 usage and limits for the key's organization
GET    /v1/plans                                 public plan limits
GET    /v1/organization                          your organization (PATCH {"name"} or {"context"}: Sync steering for every realm, with a session)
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

Endpoint: https://memstack.nidonic.online/mcp (Streamable HTTP, protocol 2025-11-25; 2025-06-18 and 2025-03-26 still work), same Bearer key, or OAuth 2.1: a client without a key
gets 401 with WWW-Authenticate pointing at https://memstack.nidonic.online/.well-known/oauth-protected-resource, registers itself
(/oauth/register), sends the person to consent in the console (PKCE S256), and receives an rc_ key as its access token.
At consent the person picks one realm or all, and Read & write or Read only (a read-only key lists only the tools that
read and gets 403 on any write); the owner changes it later in Console → Agents (PATCH /v1/orgs/{org}/keys/{id} {"readOnly"}).
Tools: mem_save {content, realm?, metadata?, externalId?, type?}, mem_find {query, realm?, limit?, mode? = hybrid|notes|pieces, threshold?, filter?},
mem_about {realm?}, mem_edit {id, text, realm?} (a new version), mem_files {path?, realm?} (list a folder or read a file), mem_remove {ids? | query? | fileIds?, realm?, dryRun? = true, scope?},
mem_notes {realm?, limit?},
mem_graph {query?, realm?, limit?} (notes, their versions and what supersedes what).
Context tools (organization-wide, no realm): mem_search {query, sources?, scope?, includeDatasets?, limit?}, mem_sources {library?, query?},
mem_tree {source, path?}, mem_read {source, path, lineStart?, lineEnd?} (a PDF: {source, page? | pageStart?, pageEnd? | section?}),
mem_grep {source, pattern, path?, fixedString?, pageStart?, pageEnd?, section?}, mem_index {url, type?, maxFiles?}.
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
mem eval <cases.json>         your own recall test: [{"question", "expect"}] scored as recall@k (--k); --out run.json
mem replay <run.json>         ask a saved run's questions again; shows changes, exits 1 on a regression (CI)
mem proxy                     a local endpoint (127.0.0.1:8790) that adds the realm's notes to Anthropic or OpenAI-compatible
                                 calls (--upstream, --port); point ANTHROPIC_BASE_URL or OPENAI_BASE_URL at it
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

Context is outside knowledge beside your notes: documentation sites, GitHub repos, HuggingFace datasets and PDFs, indexed once
and searched with vectors and full text (no model call). It never touches a realm or its notes.
- Public library: popular stacks (Next.js, React, Vue, Svelte, Angular, Astro, Supabase, Drizzle, Node.js, Deno, Bun, Hono,
  the AI SDK, FastAPI, Django, Flask, pandas, Docker, Cloudflare Workers, Expo, Laravel, Rails, Go and more), indexed by
  MemStack from their open-licensed docs and searchable by every organization. Adding one to your list is free.
- Your sources: anything you index is readable by your organization only. A source already in the library is added to
  your list instead of being indexed again. Indexing uses the files and pieces quota, like Save.
POST   /v1/context/search                        {"query": "...", "sources": ["nextjs"], "scope": "all"|"mine"|"synced", "includeDatasets": false, "limit": 10}
         -> {results: [{source: {id, name, slug, library}, path, url, heading, lines: [start, end], score, text}],
             correctedQuery}   a word no searched source contains is corrected to the closest one ("middelwaer" -> "middleware");
                               correctedQuery is the query searched, or null when nothing changed
         mode is "hybrid" (meaning and words) or "keyword": the embedding model is down, so only exact words were matched. note
         then says so; the scores order the results but are not confidence
POST   /v1/context/sources                       {"url": "https://docs.acme.dev" | "owner/repo" | "github.com/o/r/tree/main/docs" | "huggingface.co/datasets/o/n", "maxFiles": 300}
                                                 datasets also take "config" and "split"; an older name without an owner ("squad") resolves to its current one;
                                                 a PDF: a link ending in .pdf (or "type": "pdf"), or an arXiv paper ("arxiv.org/abs/2603.24472", "arxiv:2603.24472")
                                                 a repo: "branch": "v14.2.0" (a branch or tag); each version is its own source, named repo@v14.2.0
                                                 a docs site: "include": ["/docs/api"], "exclude": ["/blog", "/*/changelog"]: only, or not, these
                                                 paths and what is under them (* is anything, at most 20 each); sent again, they replace the earlier ones
PATCH  /v1/context/sources/{id}                  {"autoRefresh": false}  docs sites and repos are read again every week (only changed files are
                                                 charged) unless this is off; integrations every day. A refresh that fails keeps the earlier index
GET    /v1/context/sources                       your sources and the library sources on your list (status: queued|indexing|ready|failed)
GET    /v1/context/sources/{id}/tree             ?path=&match=  the source's files ({id} may also be a slug such as nextjs, or the name);
                                                 match: only files whose path contains it
GET    /v1/context/sources/{id}/read             ?path=&lineStart=&lineEnd=  one file or a line range
POST   /v1/context/sources/{id}/grep             {"pattern": "...", "fixedString": false, "caseSensitive": false, "path": "docs/"}  -> matches with line numbers
POST   /v1/context/sources/{id}/refresh · DELETE /v1/context/sources/{id}   re-index (changed files only) · delete (a library source: off your list)
Packages and public repos, live: tree, read and grep also take a package or repo that is not indexed as {id} (URL-encoded):
"npm:zod@3.23.8" or a range from a package.json ("npm:zod@^3.20.0"), "pypi:fastapi@0.115.0", "github:owner/repo@tag"; without
a version, the latest. It is fetched from its registry or GitHub for the call and never stored: check what a dependency's code
really does at the version you use. Each call counts as one search. A package or repo too large to grep whole answers 413
live_too_large: give "path" as one file, or index it. /v1/context/search covers indexed sources only.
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
See Documents (PDFs) below for uploading a PDF and reading it by page or section.
CLI: mem search <query> · mem index <url> · mem sources [rm|refresh <source>] · mem library [query] · mem subscribe <slug>
     mem tree <source> [path] [--match name] · mem read <source> <path> [--from N --to M] · mem grep <source> <pattern>
     npm:<package> without a version is read at the one this project has installed (else its package.json range)
     mem index <repo> --branch <tag> · mem index <docs URL> --include /docs --exclude /blog · mem sources set <source> --auto-refresh on|off
MCP: mem_search, mem_sources, mem_tree, mem_read, mem_grep, mem_index.
One project's sources: `mem sources use nextjs zod` writes "sources" to the project's .memstack.json; mem search then covers
only those (--all: everything), and the agent plugins tell the agent to search them. An MCP address can be limited too:
https://memstack.nidonic.online/mcp?source=nextjs&source=zod gives the Context tools only those sources (a filter, not an access rule).

### Context Sync (your sources in your coding agents)

Context Sync feeds your Context sources into your coding agents without a tool call. With it on, the agent hooks (MemStack's
plugins and `mem setup`) name the synced sources at session start, and on each prompt add the few pieces of them that
match it closely (score 0.45 or more), with their source and path, beside the notes. Search with "scope": "synced" reads
the same sources. Off by default; the console's Settings → Context Sync turns it on.
GET    /v1/context/sync                          -> {mode: off|all|selected, selected: [source ids], sources: [the sources agents get now]}
PUT    /v1/context/sync                          {"mode": "all"}  every source on your list, new ones too · {"mode": "selected", "sources": ["nextjs", "src_..."]}
Your computer: `mem watch <folder>` keeps a folder on your machine in Context: it sends the text and code files that
changed (at most 2,000 files, each up to 400 KB; hidden files, dependencies, build output, lockfiles and key files are
skipped, likely secrets masked), then watches the folder and sends changes as they happen. `mem watch <file.db>` does the
same for a SQLite database (read from a copy, never written): browser history as one file a day, iMessage as one file per
person a month, any other database as its text columns. Shortcuts (every profile of each): chrome, edge, brave, vivaldi,
opera, arc, firefox, safari, imessage, phone (Phone Link), stickynotes, obsidian, joplin, telegram (an export's result.json),
contacts, calendar, documents, desktop, downloads, drive, dropbox, icloud, box, vscode, cursor, windsurf, recent, screenshots
(text read on the machine by Windows' own OCR), shell, agents (every coding agent's memory and rules: Claude Code's
project memory, CLAUDE.md, AGENTS.md, GEMINI.md, Cursor/Windsurf/Cline/Copilot/Kiro rules, Codex memories). `mem index` alone lists all of them found on the machine and asks once.
Files are charged like a repo's; an unchanged one is free.
POST   /v1/context/sources/local                 {"machine": "laptop", "folder": "/home/me/notes", "name"?, "kind"?: "folder"|"chrome"|...}  -> 201 {source} (type local)
POST   /v1/context/sources/{id}/files            {"files": [{"path": "a/b.md", "content": "..."}] (≤ 25, ≤ 3 MB), "paths": [every file now], "done": true}
                                                 done: files not in paths are deleted and the source is ready
POST   /v1/context/sources/heartbeat             {"machine": "laptop", "sources": [ids]}  every 30 s while mem watch runs: the console shows the
                                                 source live (config.seenAt); not metered
POST   /v1/context/sources/{id}/error            {"error": "message" | null}  why the machine can't read it, shown in the console; null clears it
PATCH  /v1/context/sources/{id}                  {"paused": true|false}  a paused source keeps its files; nothing is read or sent
Messages (iMessage, Telegram) become one file per conversation: a person's messages with no gap over 30 minutes.
CLI: mem watch <folder|db|chrome|imessage…> · mem watch (everything of this machine) · mem watch --once · mem watch list ·
mem watch diff (what would be sent, sends nothing) · mem watch pause|resume|resync <source | --all> · mem watch rm <path>

### MemStack Feed (a project's dependencies' docs)

POST   /v1/context/feed/analyze                  {"manifest": "<file text>", "filename"?: "package.json", "manifestType"?, "includeDev"?: false}
                                                 -> {manifestType, totalDependencies, dependencies: [{name, version, registry, dev}],
                                                     mappings: [{name, registry, docsUrl, mappingSource, confidence}], unmappedPackages}  (adds nothing)
POST   /v1/context/feed                          same body + "maxNewIndexes"?: 150 (0–500)
                                                 -> {summary: {instantAccess, waitForIndexing, startedIndexing, notFound, errors, skipped},
                                                     results: {<same keys>: [{name, action, docsUrl, sourceId, message}]}}
Manifests: package.json, requirements.txt, pyproject.toml, Cargo.toml, go.mod, Gemfile. Docs come from the public library
(subscribed at once), a curated list, then the package registry (npm, PyPI, crates.io, Go, RubyGems), checked to answer.
A source the library or your organization already has is reused; the rest are indexed as your own sources, at most
maxNewIndexes new ones. Packages sharing one docs site are one source. MCP: mem_feed. CLI: mem feed [manifest…]
(nothing: every manifest in the folder) · --dry-run · --dev · --max-new N. Claude Code: /mfeed.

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

### MemStack Atlas (a compiled wiki)

An Atlas is a wiki an agent compiles from up to 20 of your Context sources and keeps up to date, so knowledge builds up
instead of being worked out again from raw files on every question. Each step reads one source (a large one in up to two
slices) and writes or updates concept and entity pages: "# Title", what is true now, then "---", a "## Timeline" of dated
evidence (only ever added to) and "## Sources". Pages link with [[Title]] or typed [[Title|uses]]. The Atlas is itself a
Context source of type atlas: tree, read, grep, search, the MCP tools and Context Sync work on it as on any source. It
holds schema.md (your conventions, read before every step and never rewritten), index.md, log.md, META.md (a snapshot),
lint-report.md, dream-report.md, concepts/, entities/ and notes/ (yours; never written). A page you write is never
overwritten. Each step is one model call charged as Sync credits; a refresh reads only the sources re-indexed since the
last build. On its own an Atlas refreshes once a day (autoRefresh, on by default; a day with no change costs nothing)
and dreams once a week (autoDream, off by default). With apps on, every connected app that feeds Context (Slack, Drive,
Linear, Calendar … with target context or both) joins the Atlas once it has been read, apps connected later included.
POST   /v1/atlas                                 {"name": "...", "sources": ["src_...", "nextjs"], "apps"?: false, "autoRefresh"?: true, "autoDream"?: false}  -> 201 {atlas, sources, pending, tokens, auto, log, lint}
GET    /v1/atlas · GET /v1/atlas/{id}            your Atlases · one, with its sources (built: current|stale|pending), auto, log and lint
PATCH  /v1/atlas/{id}                            {"name"?, "autoRefresh"?: bool, "autoDream"?: bool, "apps"?: bool, "remove"?: [sources]}  (pages of a removed source stay)
POST   /v1/atlas/{id}/cancel                     stop the update that is running; what it wrote stays
GET    /v1/atlas/{id}/graph                      {nodes: [{id, title, folder}], edges: [{source, target, type}]}  from [[links]], no model
POST   /v1/atlas/{id}/refresh                    {"add"?: [sources], "force"?: true}  re-read what changed (force: everything)
POST   /v1/atlas/{id}/dream                      write pages for what is linked but missing; dream-report.md lists connections and contradictions
GET    /v1/atlas/{id}/lint                       {pages, broken, orphans, missing, contradictions, stale}: plain code, no model
PUT    /v1/atlas/{id}/pages                      {"path": "notes/idea.md", "content": "..."}  your page (409 atlas_busy while it is being written)
         errors: 402 plan_limit · 409 atlas_busy · 503 atlas_unavailable. Read pages with /v1/context/sources/{id}/tree|read|grep.
CLI: mem atlas · mem atlas new <name> <source>... · mem atlas show|lint|refresh|dream|graph|cancel <atlas> · mem atlas write <atlas> <path> <file>
· mem atlas set <atlas> [--auto-refresh on|off] [--auto-dream on|off] [--name <name>] [--remove <source>].
Console: Context → Atlas.

### Documents (PDFs) and the Document Agent

A PDF is a Context source read page by page (papers, books, manuals, specs; at most 25 MB and 2,000 pages). Its table of
contents comes from the PDF's bookmarks, else from its headings; every piece keeps its page, so search results, reads and
grep matches name the page. A page without a text layer (a scan, a drawing) is indexed as such and reported, not read by
a model. Upload the bytes (in parts past 4 MB: requests through this site stop at 4.5 MB), or index a link or an arXiv
paper with POST /v1/context/sources. The same file uploaded again is the same source.
POST   /v1/context/sources/pdf                   ?file=paper.pdf&size=<whole size>&name=  body: the PDF's bytes (Content-Type: application/pdf),
                                                 or its first part -> 202 {source} · {source, upload: {received, size}} · {source, existing: true}
PUT    /v1/context/sources/{id}/pdf              ?offset=<bytes received>  body: the next part; the last part starts the reading
                                                 (409 wrong_offset names the offset expected)
GET    /v1/context/sources/{id}/pdf              the file (Range: bytes=a-b gives that part, 206)
GET    /v1/context/sources/{id}/pages            ?start=&end=  each page: number, printed label, whether it has text
GET    /v1/context/sources/{id}                  a PDF adds pages, sections and outline: [{id, title, level, pageStart, pageEnd}]
GET    /v1/context/sources/{id}/tree             a PDF: its table of contents as text ("- [0003] Results (pages 3-4)")
GET    /v1/context/sources/{id}/read             a PDF: ?page= | ?pageStart=&pageEnd= (≤30 pages) | ?section=0003  -> content with
                                                 "--- Page N ---" markers, pageStart, pageEnd, totalPages, truncated, next
POST   /v1/context/sources/{id}/grep             a PDF also takes "pageStart", "pageEnd" and "section"; matches carry "page"

The Document Agent answers a question about one PDF. It reads the table of contents, searches, opens sections and pages
and greps for exact figures, for up to 16 steps, then answers; every claim cites the page it came from, and a claim no
page supports is not made. It is a Terra run with "document" instead of "sources", charged the same way (Sync credits).
POST   /v1/terra                                 {"query": "...", "document": "src_...", "followUp": "ter_..."}   (followUp optional: an
                                                 earlier answered run on the same document, whose question and answer it keeps in mind)
                                                 "schema": a JSON Schema for the answer as data. It describes an object and uses type, properties,
                                                 required, items, enum and additionalProperties, with descriptions the agent reads
         -> 202 {run, events}   400 not_pdf · 409 document_not_ready · 400 invalid_follow_up
GET    /v1/terra/{id}                            a document run adds: kind: "document", document: {id, name}, answer (the answer with
                                                 each [n] written as its page, "[p. 4]"), citations: [{n, page_number, page_label,
                                                 section_title, content, tool_source}]; references carry page, label and section.
                                                 With a schema: data (checked against it), dataPages {field: [pages]}, dataError (null, or
                                                 why there is no data: a reply that does not match is tried once more, never passed on)
GET    /v1/terra                                 ?kind=research|document&document=<id>  only those runs
CLI: mem index paper.pdf · mem ask <document> "<question>" [--continue] [--schema fields.json] · mem ask list [document]
     mem tree <document> · mem read <document> --page N | --pages 3-7 | --section 0003 · mem grep <document> <pattern> --pages 3-7
MCP: mem_tree (the contents), mem_read with page/pageStart/pageEnd/section, mem_grep with pageStart/pageEnd/section.
Console: Context → Documents (the PDF beside the agent's answers; a page chip opens that page).

## Models

Find calls no model. Every model below is hosted by NVIDIA and runs on MemStack's side; you never need a model key.
- Embeddings: nvidia/nemotron-3.5-embed-1b (384 dimensions). Embeds every piece and note on Save, and the question on Find.
- Sync, reconciliation: nvidia/nemotron-3.5-lightning-30b-a3b. Decides which notes supersede, repeat, extend or conflict
  with others, and what they imply. Metered as Sync credits.
- Sync, writing (paid plans): nvidia/nemotron-3-ultra-550b-a55b. Rewrites a conversation's notes from its turns.
  On the free plan, rules write the notes instead.
- Playground (console): nvidia/nemotron-3.5-super-vl-120b-a12b, metered as Sync credits. Or bring your own key for Anthropic, OpenAI, Google, NVIDIA or OpenRouter and any model id; the key is
  sent with each request and never stored.

## Facts

- Find never calls a language model; it combines semantic and keyword retrieval, so it stays fast and cheap.
- Sync uses a language model in the background to decide which notes supersede which and what they imply,
  and on paid plans to write a conversation's notes from its turns.
- Save splits compound sentences, versions explicit corrections and sets expiry without a model.
- Data is stored in MemStack's managed cloud. Hosted only; no self-hosted edition.
- Terms of Service: https://memstack.nidonic.online/terms. Privacy Policy: https://memstack.nidonic.online/privacy.

Copyright © 2026 MemStack. All rights reserved.
