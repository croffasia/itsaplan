import type { AnySpan } from '@mastra/core/observability';
import { createTool } from '@mastra/core/tools';
import type { z } from 'zod';
import type { ProjectRow } from '#modules/projects/service';
import type { ActivityPage } from '#modules/analytics/service';
import {
  routeTools,
  withoutFields,
  type McpInputSchema,
  type McpRouteTool,
  type ViewedAttachments,
} from '#mcp/generate';
import type { Permission } from '#shared/guards';
import { dispatchTool } from '#mcp/dispatch';
import { getMcpApp } from '#mcp/app-ref';
import { compactProjectActivity } from './activity-result';
import { allActions, alwaysOnKeys, normalizeToolKeys, toolMeta, type ToolMeta } from './catalog';
import { collapseNumericSchema } from './numeric-schema';
import { restoreNullableTypes } from './nullable-schema';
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

// Mastra accepts a JSON Schema wrapped in the ai-sdk schema protocol: an object
// carrying Symbol.for("vercel.ai.schema") alongside the raw schema. The symbol comes
// from the global registry, which is what lets an object built here be recognised by
// the ai-sdk copy bundled inside Mastra. Passing the route's schema through
// unconverted leaves the route's TypeBox definition as the only validator (`validate`
// is undefined, so nothing is checked before dispatch) — invalid model input reaches
// the route and comes back as its normal 400, which the model reads and retries.
// The cast is the seam between the two: Mastra accepts this object at runtime but
// types inputSchema as a Zod schema, and the arguments are a JSON object either way.
const AI_SDK_SCHEMA = Symbol.for('vercel.ai.schema');

function jsonSchemaInput(schema: McpInputSchema): z.ZodType<Record<string, unknown>> {
  return {
    [AI_SDK_SCHEMA]: true,
    _type: undefined,
    jsonSchema: collapseNumericSchema(restoreNullableTypes(schema)),
    validate: undefined,
  } as unknown as z.ZodType<Record<string, unknown>>;
}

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

// Builds the route-backed tools for one agent, keyed by tool id. The read-only
// always-on actions are always included; a mutating action only when its key is in
// enabledActions (the agent's granted actions, from ai_agent.tools), with what it needs.
// A locked action gives nothing.
// `work` is the run or chat the tools serve, passed on to the runs their calls start.
export function buildRouteTools(
  projects: ProjectRow[],
  apiKey: string,
  enabledActions: string[],
  work: AgentWork,
): Record<string, ReturnType<typeof createTool>> {
  const granted = new Set(alwaysOnKeys());
  for (const key of normalizeToolKeys(enabledActions)) {
    const action = toolMeta(key);
    if (!action || action.locked) continue;
    granted.add(key);
    for (const need of action.needs ?? []) granted.add(need);
  }
  return buildNamedRouteTools(projects, apiKey, granted, work);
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
    inputSchema: jsonSchemaInput(schema),
    toModelOutput: route.images ? imageModelOutput : undefined,
    execute: async (input, context) => {
      const args: Record<string, unknown> = { ...input };
      for (const name of hidden) delete args[name];
      if (filledProject) args.projectKey = filledProject.ref;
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
