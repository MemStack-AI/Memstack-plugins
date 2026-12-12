# MemStack for Claude Desktop (.mcpb)

MemStack's MCP tools in Claude Desktop. Build the bundle with the MCPB CLI, then open it in Claude Desktop:

```bash
npx @anthropic-ai/mcpb pack plugins/claude-desktop memstack.mcpb
```

Claude Desktop asks for an API key (an `rc_` key from the console) and keeps it in the system keychain. `server/` is the
same stdio bridge the other plugins use (`npm run copy:hooks` keeps it current). Without a bundle: `mem setup claude-desktop`.
