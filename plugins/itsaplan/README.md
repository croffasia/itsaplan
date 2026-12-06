# It's a Plan agent plugin

Skills for coding agents that work on or with [It's a Plan](https://itsaplan.dev):
install and develop the monorepo, drive issues through the MCP server and REST API,
and run the contribution skills, which live in [`.agents/skills/`](../../.agents/skills/)
and are linked from [`skills/`](skills/) for plugin installs.

Codex and other agents that read `.agents/plugins` use
[`.agents/plugins/marketplace.json`](../../.agents/plugins/marketplace.json).
Claude Code also reads [`.claude-plugin/marketplace.json`](../../.claude-plugin/marketplace.json).
Both list the same `itsaplan@itsaplan` plugin.

```sh
# Agents that support .agents/plugins
# add croffasia/itsaplan as a marketplace, then install itsaplan@itsaplan

# Codex
codex plugin marketplace add croffasia/itsaplan
codex plugin add itsaplan@itsaplan

# Claude Code
claude plugin marketplace add croffasia/itsaplan
claude plugin install itsaplan@itsaplan
```

The bundled MCP server is declared in [`.mcp.json`](.mcp.json). Set
`ITSAPLAN_API_URL` to the API origin (for example `http://localhost:3000`) and
`ITSAPLAN_API_KEY` to a personal or external-agent key. Enable MCP for the team
and project in Settings → MCP Server. See [docs/runner.md](../../docs/runner.md).
