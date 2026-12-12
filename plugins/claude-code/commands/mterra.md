---
description: Research a question with MemStack Terra (your indexed docs, repos and datasets, the public library and the web) and get a cited report
argument-hint: <research question>
allowed-tools: Bash(node:*)
---

Run MemStack Terra on the question below with the Bash tool, using a timeout of 600000 ms (research usually takes one to four minutes):

node "${CLAUDE_PLUGIN_ROOT}/scripts/mem.mjs" terra "<the question below, with any double quotes escaped>"

Question: $ARGUMENTS

If no question follows "Question:", ask the user what to research and stop.

When it finishes, show the user the report as it printed it, keeping its [n] citations, then the References list. Do not add facts the report does not contain. If the command timed out, say the research is still running on MemStack and offer to follow it with `node "${CLAUDE_PLUGIN_ROOT}/scripts/mem.mjs" terra show <id>`, taking the id (ter_…) from the output's first line. If it printed an error (not logged in, Sync credits ran out, too many runs at once), tell the user that error in one line.
