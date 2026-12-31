import type { AnySpan } from '@mastra/core/observability';
import { createTool } from '@mastra/core/tools';
import type { ProjectRow } from '#modules/projects/service';
import type { ActivityPage } from '#modules/analytics/service';
import {
  routeTools,
  withoutFields,
  type McpRouteTool,
  type ViewedAttachments,
} from '#mcp/generate';
import type { Permission } from '#shared/guards';
import { dispatchTool } from '#mcp/dispatch';
import { getMcpApp } from '#mcp/app-ref';
import { compactProjectActivity } from './activity-result';
import { allActions, grantedActions, toolMeta, type ToolMeta } from './catalog';
import { jsonSchemaInput } from './json-schema';
import { restoreNullableTypes } from './nullable-schema';
import { collapseNumericSchema } from './numeric-schema';
import { actFor, type AgentWork } from '../../run-initiator';

// The tools an internal agent uses to work in its projects, built from the routes
// tagged with mcpTool() — the same table the MCP endpoint serves. A tool call is
// dispatched as an in-process request against the real route with the agent's API
// key, so the route's schema, permission guard, and error model apply unchanged.
// Nothing about an endpoint is restated here: this file only picks which routes an
// agent gets and binds them to the run's projects. With one project projectKey is filled
// in; with several the model names one, and the guards refuse any project, and any
// object addressed by id, outside them.
//
// An agent's rights are therefore the intersection of two things: the actions it was
// granted (catalog.ts, stored in ai_agent.tools) and what its team role permits.
// A tool it holds but its role forbids returns the route's normal 403.

// A route answers with JSON; a 204 answers with nothing. Anything else is handed to
// the model as-is rather than crashing the run.
function parseBody(text: string): unknown {
  if (!text) return { ok: true };
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// The images of an image tool reach the model as image parts, not as base64 text, the
// way the MCP endpoint hands them to a client (imageContent in mcp/result.ts). A failed
// call carries no images and goes to the model unchanged.
export function imageModelOutput(output: unknown) {
  const { images, others } = output as Partial<ViewedAttachments>;
  if (!Array.isArray(images)) return undefined;
  const named = images.map(({ id, filename, contentType }) => ({ id, filename, contentType }));
  return {
    type: 'content',
    value: [
      { type: 'text', text: JSON.stringify({ images: named, others }) },
      ...images.map((image) => ({
        type: 'image-data',
        data: image.data,
        mediaType: image.contentType,
      })),
    ],
  };
}

// The catalog list_ai_agent_tools returns: each action with the permission its route
// asserts, so a caller can tell which role an action needs. An action with no route
// behind it, or one whose route asks only for project membership, has none.
export function actionCatalog(): (ToolMeta & { permission?: Permission })[] {
  const byName = new Map(routeTools(getMcpApp()).map((route) => [route.name, route]));
  return allActions().map((action) => ({
    ...action,
    permission: byName.get(action.key)?.permission,
  }));
}

// The tools a chat on the home page adds: the projects it works in, and the reads across them.
export const ACROSS_PROJECT_TOOLS = [
  'list_projects',
  'list_issues_all_projects',
  'search_issues_all_projects',
  'list_cycles_all_projects',
];

// Every built-in tool name the core runtime can provide (enabled on the agent or not),
// so a remote or user-defined tool can never shadow a built-in name.
export function builtInToolNames(): Set<string> {
  return new Set([
    ...allActions().map((action) => action.key),
    ...ACROSS_PROJECT_TOOLS,
    ...routeTools(getMcpApp()).map((route) => route.name),
    'read_skill',
  ]);
}

// Builds the route-backed tools for one agent, keyed by tool id. `enabledActions` is the
// agent's ai_agent.tools.
// `work` is the run or chat the tools serve, passed on to the runs their calls start.
export function buildRouteTools(
  projects: ProjectRow[],
  apiKey: string,
  enabledActions: string[],
  work: AgentWork,
): Record<string, ReturnType<typeof createTool>> {
  return buildNamedRouteTools(projects, apiKey, grantedActions(enabledActions), work);
}

// The tools of the routes with these names, whatever the catalog grants.
export function buildNamedRouteTools(
  projects: ProjectRow[],
  apiKey: string,
  names: Iterable<string>,
  work: AgentWork,
): Record<string, ReturnType<typeof createTool>> {
  const wanted = new Set(names);
  const tools: Record<string, ReturnType<typeof createTool>> = {};
  for (const route of routeTools(getMcpApp())) {
    if (!wanted.has(route.name)) continue;
    tools[route.name] = buildOne(route, projects, apiKey, work);
  }
  return tools;
}

function buildOne(
  route: McpRouteTool,
  projects: ProjectRow[],
  apiKey: string,
  work: AgentWork,
): ReturnType<typeof createTool> {
  const overrides = toolMeta(route.name)?.overrides;
  const filledProject =
    projects.length === 1 && route.pathParams.includes('projectKey') ? projects[0] : null;
  const bound = projects.map((p) => p.id);
  // Arguments the model never gets to set: projectKey when the run has one project, which
  // the runtime fills in so a call cannot name another one, plus whatever the catalog
  // hides.
  const hidden = [...(overrides?.hide ?? [])];
  if (filledProject) hidden.push('projectKey');
  const schema = withoutFields(route.inputSchema, hidden);

  return createTool({
    id: route.name,
    description: overrides?.description ?? route.description,
    inputSchema: jsonSchemaInput(
      collapseNumericSchema(restoreNullableTypes(schema)) as Record<string, unknown>,
    ),
    // Otherwise Mastra drops each null an OpenAI model sends, so it cannot clear a field.
    strict: false,
    toModelOutput: route.images ? imageModelOutput : undefined,
    execute: async (input, context) => {
      const args: Record<string, unknown> = { ...input };
      for (const name of hidden) delete args[name];
      if (filledProject) args.projectKey = filledProject.ref;
      if (route.tier !== 'read') work.onWrite?.();
      const { text, isError, workedProjectIds } = await actFor(work, () =>
        dispatchTool(
          getMcpApp(),
          route,
          args,
          { kind: 'api-key', apiKey },
          { viaMcpEndpoint: false, projectIds: bound },
        ),
      );
      if (projects.length > 1) noteWorked(context?.tracingContext?.currentSpan, workedProjectIds);
      const body = parseBody(text);
      // A route failure is returned to the model as a result rather than thrown, so
      // it can correct the call instead of the run aborting. Custom tools do the same.
      if (isError) return { error: body };
      if (route.name === 'get_project_activity') {
        return compactProjectActivity(body as ActivityPage);
      }
      return body;
    },
  });
}

// A chat across several projects names on its trace, as `projectIds`, the projects its tool
// calls worked in, which its cost is split between (see analytics.ts). The trace's root span
// is open until the answer ends and holds what the earlier calls noted.
function noteWorked(span: AnySpan | undefined, projectIds: number[]): void {
  let root = span;
  while (root?.parent) root = root.parent;
  if (!root || projectIds.length === 0) return;
  const noted: unknown = root.metadata?.projectIds;
  const before = Array.isArray(noted) ? (noted as number[]) : [];
  root.update({ metadata: { projectIds: [...new Set([...before, ...projectIds])] } });
}
