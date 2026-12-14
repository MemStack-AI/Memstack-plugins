---
description: MemStack Feed: put the documentation of every dependency of this project (package.json, requirements.txt, pyproject.toml, Cargo.toml, go.mod, Gemfile) into MemStack Context
argument-hint: [manifest | folder] [--dry-run] [--dev] [--max-new N]   (nothing: the manifests in this folder)
allowed-tools: Bash(node:*)
---

Run MemStack Feed with the Bash tool, using a timeout of 600000 ms (each dependency is looked up in its registry):

node "${CLAUDE_PLUGIN_ROOT}/scripts/mem.mjs" feed $ARGUMENTS

It reads the project's dependency manifests (the ones named, or with nothing, those in the current folder: package.json, requirements.txt, pyproject.toml, Cargo.toml, go.mod, Gemfile) and finds each dependency's documentation. A stack MemStack's public library holds is added at once, one the organization already has is reused, and the rest are indexed in the background (at most 150 new ones, or --max-new N). Dev dependencies only with --dev. --dry-run shows where each package's docs are and adds nothing.

Show the user what it printed: the counts per manifest, then the packages. Do not add packages or URLs it did not print. If it printed an error (not logged in, a plan limit, an unknown manifest), tell the user that error in one line.

Afterwards, the indexed docs are searched with the mem_search tool, and Context Sync feeds them into new sessions.
