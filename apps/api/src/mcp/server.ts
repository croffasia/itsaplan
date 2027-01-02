import {
  McpServer,
  type CallToolRequest,
  type CallToolResult,
  type Server,
  type Tool,
} from '@modelcontextprotocol/server';
import { declaresTasksExtension, TasksExtension } from '@modelcontextprotocol/server/ext/tasks';
import { agentTeam } from '#modules/agents/core/service';
import { actFor, namedRunWork, type AgentWork } from '#modules/agents/core/run-initiator';
import { getAppVersion } from '#modules/settings/updates';
import { listTeams } from '#modules/teams/service';
import type { McpApp } from './types';
import { routeTools, withoutFields, type McpRouteTool } from './generate';
import { dispatchTool } from './dispatch';
import { CATALOG_INSTRUCTIONS, SERVER_INSTRUCTIONS } from './instructions';
import type { McpCredential } from './credential';
import { approvalTasks, waitingRequest } from './approval-tasks';
import { imageContent, toolFailure } from './result';
import { agentMcpTools, callConfiguredTool, mcpInputSchema } from './configured-tools';
import { PRIMARY_TOOLS, callCatalogTool, catalogTools } from './catalog';

// The path param of every team-scoped route.
const TEAM_PARAM = 'teamId';

// The team of a person who is in exactly one, or null: anyone else names it on each call.
//
// A client knows projects, not teams, so the team is resolved from the key where it can
// be. It is never resolved from projectKey: an agent has to be creatable in a team that
// holds no project.
async function onlyTeam(userId: string): Promise<number | null> {
  const teams = await listTeams(userId, { mcpOnly: true });
  return teams.length === 1 ? teams[0].id : null;
}

// An agent's tool with only a delete marked destructive. Nobody is there to approve its
// calls, and `codex exec` cancels a call of a tool marked destructive, an edit included.
function withDeleteHintOnly(tool: McpRouteTool): McpRouteTool {
  const destructiveHint = tool.tier === 'destructive';
  return { ...tool, annotations: { ...tool.annotations, destructiveHint } };
}

// A low-level MCP Server for one request. tools/list returns every route tagged
// with x-mcp, and for an agent's key the configured tools enabled on it; tools/call
// dispatches to the real route via app.handle with the caller's API key, or runs the
// configured tool. The tools are served by the low-level Server, so the route's
// TypeBox JSON Schema can be the tool inputSchema without converting to Zod; McpServer
// around it only sets up the tasks extension. Arguments are validated by the route itself,
// not here.
//
// With `catalog` (POST /mcp without ?tools=all), tools/list returns the catalog tools and
// the primary route tools in place of the whole table, whose definitions cost a client that
// loads them eagerly about 150,000 tokens per session. The other route tools are found
// with discover and run through the execute tools. A direct call of one still works, for a
// script and for a client that holds the whole list.
export async function buildMcpServer(
  app: McpApp,
  credential: McpCredential,
  userId: string,
  clientRequest?: Request,
  catalog = false,
): Promise<Server> {
  const tasks = new TasksExtension(approvalTasks, { principal: () => userId });
  const { server } = new McpServer(
    // `name` is the stable programmatic identifier; `title` is the human-readable
    // display name a client shows to the user (per the MCP Implementation spec).
    { name: 'itsaplan', title: "It's a Plan", version: getAppVersion() },
    // `instructions` reaches the client in the initialize response and covers what
    // no single tool description can: how a column is picked, how far a request to
    // "work on an issue" goes.
    {
      capabilities: { tools: {} },
      extensions: [tasks],
      instructions: catalog ? CATALOG_INSTRUCTIONS : SERVER_INSTRUCTIONS,
    },
  );

  const ofAgent = await agentTeam(userId);
  const teamId = ofAgent ?? (await onlyTeam(userId));
  const isAgent = ofAgent !== null;
  const table = isAgent ? routeTools(app).map(withDeleteHintOnly) : routeTools(app);
  const byName = new Map(table.map((t) => [t.name, t]));
  const needsTeam = (tool: McpRouteTool) => tool.pathParams.includes(TEAM_PARAM);

  // A caller whose team is already known does not get to name one.
  const inputSchemaOf = (tool: McpRouteTool) =>
    teamId !== null && needsTeam(tool)
      ? withoutFields(tool.inputSchema, [TEAM_PARAM])
      : tool.inputSchema;

  const catalogDefs = catalog ? catalogTools(isAgent) : [];
  const listed = catalog ? PRIMARY_TOOLS.flatMap((name) => byName.get(name) ?? []) : table;
  const taken = new Set([...byName.keys(), ...catalogDefs.map((t) => t.name)]);
  const configured = () => agentMcpTools(userId, taken, clientRequest);
  // An external agent's calls in a run work for that run's initiator (see run-initiator.ts).
  let work: Promise<AgentWork | null> | undefined;
  const workOf = () =>
    (work ??= clientRequest ? namedRunWork(userId, clientRequest.headers) : Promise.resolve(null));

  server.setRequestHandler('tools/list', async () => {
    const tools = [
      ...catalogDefs,
      ...listed.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: inputSchemaOf(t),
        annotations: t.annotations,
        outputSchema: catalog || t.images ? undefined : t.outputSchema,
      })),
      ...(await configured()).map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: mcpInputSchema(t),
      })),
    ];
    return { tools: tools as Tool[] };
  });

  const callRouteTool = async (tool: McpRouteTool, input: Record<string, unknown>) => {
    const args = { ...input };
    if (
      (tool.name === 'list_issues' || tool.name === 'list_issues_all_projects') &&
      args.startingAfter != null &&
      args.startingAfter !== '' &&
      typeof args.startingAfter !== 'number'
    ) {
      return toolFailure(400, 'startingAfter must be a number');
    }
    if (needsTeam(tool)) {
      if (teamId !== null) args[TEAM_PARAM] = teamId;
      else if (args[TEAM_PARAM] == null) {
        return toolFailure(
          400,
          'teamId is required: no single team follows from your key. Call list_teams and ' +
            'pass the id of the team to act in.',
        );
      }
    }
    const { text, isError, structuredContent } = await actFor(await workOf(), () =>
      dispatchTool(app, tool, args, credential, { viaMcpEndpoint: true, clientRequest }),
    );
    if (tool.images && !isError) return { content: imageContent(JSON.parse(text)) };
    return { content: [{ type: 'text' as const, text }], isError, structuredContent };
  };

  const callTool = async ({
    name,
    arguments: args = {},
  }: CallToolRequest['params']): Promise<CallToolResult> => {
    if (catalogDefs.some((t) => t.name === name)) {
      return callCatalogTool(name, args, { table, inputSchemaOf, call: callRouteTool });
    }
    const tool = byName.get(name);
    if (!tool) {
      const own = (await configured()).find((t) => t.name === name);
      if (own) return actFor(await workOf(), () => callConfiguredTool(own, { ...args }));
      return toolFailure(404, `Unknown tool: ${name}`);
    }
    return callRouteTool(tool, args);
  };

  server.setRequestHandler('tools/call', async (req, ctx) => {
    const result = await callTool(req.params);
    const approvalId = waitingRequest(result);
    // A run is started again with the decision, so its client does not wait for it.
    if (approvalId === null || !declaresTasksExtension(ctx) || (await workOf())) return result;
    return tasks.create(ctx, { context: { approvalId } });
  });

  return server;
}
