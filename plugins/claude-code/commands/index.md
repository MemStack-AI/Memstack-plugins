---
description: Index into MemStack Context: this whole PC (browser history, documents, Google Drive, contacts), or one folder, file, calendar link or URL
argument-hint: [folder | file | calendar link | URL]   (nothing: this whole PC)
allowed-tools: Bash(mem:*)
---

Index into MemStack Context with the `mem` CLI, using the Bash tool.

What to index: $ARGUMENTS

If nothing follows "What to index:", index this whole PC, and ask first:
1. Run `mem index --dry-run` and show the user its output: what was found on this PC and what needs them once (a Google Calendar link, a Google Contacts export).
2. Ask whether to send those to MemStack and compile their "About me" Atlas (it uses Sync credits). Stop unless they say yes.
3. Only then run `mem index --yes` with a timeout of 600000 ms, and show the user the lines it printed.

Otherwise run `mem index "<what to index>" --yes` with a timeout of 600000 ms and show what it printed. It may be a folder or file path, a calendar's private iCal link, a docs URL, a GitHub repo (owner/name), a HuggingFace dataset or a PDF.

If `mem` is not found, tell the user to run the one-line setup from the console (Settings → Context Sync) and stop. If it printed an error (not logged in, a plan limit), tell the user that error in one line. Never print a calendar link back to the user or into the conversation more than needed: it is a password to that calendar.
