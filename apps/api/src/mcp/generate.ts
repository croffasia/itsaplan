import type { Permission } from '#shared/guards';
import type { McpApp } from './types';
import { outputSchema, type McpOutputSchema } from './result';
import { VIEW, viewArgument, withCompact } from './compact';

// Turns the assembled app's routes into MCP tool descriptors. A route opts in by
// carrying an `x-mcp` extension in its OpenAPI `detail` (see mcpTool). The route's
// own TypeBox schemas and permission guard stay the single source of truth: the
// generated tool only forwards a call to the route through app.handle (dispatch.ts),
// so validation, permissions, and the error model are reused, never duplicated.

// The JSON Schema an MCP client receives for a tool's arguments. TypeBox emits
// JSON Schema, so the route schemas are merged into this shape and normalized by mcpField.
export interface McpInputSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required: string[];
}

// Behaviour hints an MCP client reads to decide what a tool may do — chiefly
// whether a call needs the user's confirmation before it runs. Hints, not
// guarantees: the route's guard is still what actually enforces anything.
export interface McpToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

// What a route states about its tool where the HTTP method does not say it.
export interface McpToolHints extends Omit<McpToolAnnotations, 'title'> {
  // Whether a write only adds data. By default a POST does and any other method does not.
  additive?: boolean;
}

export interface McpRouteTool {
  name: string;
  description: string;
  method: string;
  // The route path template, e.g. "/projects/:projectKey/issues".
  path: string;
  // Path param names parsed from the template, e.g. ["projectKey"].
  pathParams: string[];
  // Whether the route declares a body schema. The method alone does not say: a
  // DELETE carries one where the deletion needs an argument.
  hasBody: boolean;
  inputSchema: McpInputSchema;
  outputSchema: McpOutputSchema;
  annotations: McpToolAnnotations;
  // The execute tool that runs it in catalog mode. Not read from destructiveHint, which is
  // also true for an edit: 'destructive' is only a tool that deletes or revokes.
  tier: 'read' | 'write' | 'destructive';
  // Set by mcpImageTool.
  images: boolean;
  // Set by mcpCompactTool: the fields of the compact result.
  compact: readonly string[] | null;
  // The cell of the role matrix the route's guard asserts, published by the guard as
  // `x-permission` on the route's detail. Absent on a route that asks only for
  // project membership, and on team and workspace Docs, which grant by team or workspace
  // rights.
  permission?: Permission;
}

// Marks a route as an MCP tool. Spread into a route's `detail`:
//
//   detail: { summary: "Create an issue", ...mcpTool("create_issue") }
//
// The HTTP method already states how a route behaves, so it supplies the
// annotations by default (see methodAnnotations). Pass the second argument only
// where the method understates it — a POST that revokes a credential or turns
// down an invite is destructive even though POST as a class is not:
//
//   detail: { ...mcpTool("regenerate_ai_agent_key", { destructiveHint: true }) }
//
// A POST that changes existing data without deleting any takes `additive: false`.
//
// `x-mcp` is an OpenAPI extension key, so it rides along in the route's detail,
// is read back from app.routes by generateRouteTools, and does not show up as a
// real field in the REST/OpenAPI docs.
export function mcpTool(
  tool: string,
  hints?: McpToolHints,
): { 'x-mcp': { tool: string; hints?: McpToolHints } } {
  return { 'x-mcp': { tool, hints } };
}

// Marks a route answering in the shape of ViewAttachmentsResponse as an MCP tool whose images
// reach the model as image content, not as base64 text.
export function mcpImageTool(tool: string): { 'x-mcp': { tool: string; images: true } } {
  return { 'x-mcp': { tool, images: true } };
}

// Marks a route as an MCP tool that answers with only `fields` of its response, each row of
// a list cut the same way, unless the call sets `view: "full"` (compact.ts).
export function mcpCompactTool(
  tool: string,
  fields: readonly string[],
  hints?: McpToolHints,
): { 'x-mcp': { tool: string; compact: readonly string[]; hints?: McpToolHints } } {
  return { 'x-mcp': { tool, compact: fields, hints } };
}

export interface ViewedAttachments {
  images: { id: string; filename: string; contentType: string; data: string }[];
  others: unknown[];
}

// What the HTTP method alone says about a route. A GET only reads; a DELETE
// removes and repeats harmlessly; PUT/PATCH replace in place, so repeating one
// lands on the same state; POST creates, so it does not.
function methodAnnotations(method: string): McpToolAnnotations {
  switch (method.toUpperCase()) {
    case 'GET':
      return { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
    case 'DELETE':
      return { readOnlyHint: false, destructiveHint: true, idempotentHint: true };
    case 'PUT':
    case 'PATCH':
      return { readOnlyHint: false, destructiveHint: false, idempotentHint: true };
    default:
      return { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
  }
}

// destructiveHint is read first: a tool carrying both hints is run as destructive.
function tierOf(hints: McpToolAnnotations): McpRouteTool['tier'] {
  if (hints.destructiveHint) return 'destructive';
  return hints.readOnlyHint ? 'read' : 'write';
}

export function withoutFields(schema: McpInputSchema, names: string[]): McpInputSchema {
  const properties = { ...schema.properties };
  for (const name of names) delete properties[name];
  return {
    type: 'object',
    properties,
    required: schema.required.filter((name) => !names.includes(name)),
  };
}

function extractPathParams(path: string): string[] {
  return [...path.matchAll(/:([^/]+)/g)].map((m) => m[1]);
}

// hooks.params/query/body hold the TypeBox schema the route declared (a JSON
// Schema object with `properties`/`required`). Merge the three into one object
// schema for the tool's arguments. Path params are always added as required: a
// route often omits an explicit `params` schema for a string id, which would
// otherwise leave the path param out of the tool's arguments entirely.
interface SchemaShape {
  properties?: Record<string, unknown>;
  required?: unknown;
  anyOf?: SchemaShape[];
  oneOf?: SchemaShape[];
}

export function isSchemaObject(node: unknown): node is Record<string, unknown> {
  return typeof node === 'object' && node !== null && !Array.isArray(node);
}

function isNumericStringBranch(node: unknown): boolean {
  if (!isSchemaObject(node)) return false;
  if (node.type !== 'string') return false;
  if (node.format !== 'numeric' && node.format !== 'integer') return false;
  for (const key of Object.keys(node)) {
    if (key !== 'type' && key !== 'format' && key !== 'default') return false;
  }
  return !('default' in node) || node.default === 0;
}

function isNumericBranch(node: unknown): node is Record<string, unknown> {
  return (
    isSchemaObject(node) &&
    (node.type === 'number' || node.type === 'integer') &&
    !('anyOf' in node) &&
    !('oneOf' in node)
  );
}

function isStringConstBranch(node: unknown): node is { type: 'string'; const: string } {
  if (!isSchemaObject(node)) return false;
  if (node.type !== 'string' || typeof node.const !== 'string') return false;
  for (const key of Object.keys(node)) {
    if (key !== 'type' && key !== 'const') return false;
  }
  return true;
}

function isNullBranch(node: unknown): boolean {
  return isSchemaObject(node) && node.type === 'null' && Object.keys(node).length === 1;
}

// Numeric unions collapse because dispatch.ts stringifies path and query args and JSON
// bodies accept numbers. Nullable unions collapse only when the non-null branch has a
// single type without `enum` or `const`, because Ajv rejects `null` against those.
function collapseUnion(out: Record<string, unknown>): Record<string, unknown> {
  const branches = out.anyOf;
  if (!Array.isArray(branches) || branches.length === 0) return out;

  if (branches.length === 2) {
    const [first, second] = branches;
    let numberBranch: Record<string, unknown> | null = null;
    if (isNumericStringBranch(first) && isNumericBranch(second)) {
      numberBranch = second;
    } else if (isNumericStringBranch(second) && isNumericBranch(first)) {
      numberBranch = first;
    }
    if (numberBranch) {
      const { anyOf: _anyOf, ...rest } = out;
      return { ...rest, ...numberBranch };
    }
  }

  if (branches.every(isStringConstBranch)) {
    const { anyOf: _anyOf, ...rest } = out;
    return { ...rest, type: 'string', enum: branches.map((b) => b.const) };
  }

  if (branches.length === 2) {
    const [first, second] = branches;
    let nonNull: Record<string, unknown> | null = null;
    if (isNullBranch(first) && isSchemaObject(second)) {
      nonNull = second;
    } else if (isNullBranch(second) && isSchemaObject(first)) {
      nonNull = first;
    }
    if (
      nonNull &&
      typeof nonNull.type === 'string' &&
      nonNull.type !== 'null' &&
      !('enum' in nonNull) &&
      !('const' in nonNull)
    ) {
      const { anyOf: _anyOf, ...rest } = out;
      return { ...nonNull, ...rest, nullable: true };
    }
  }

  return out;
}

// t.Nullable() adds OpenAPI's `nullable: true` beside an anyOf that already holds the
// `{ type: 'null' }` branch. Ajv, which MCP clients use to check arguments, refuses
// `nullable` without a `type` and so rejects the whole tool, so it is dropped there.
//
// t.Numeric() and t.Integer() are a union of a numeric string with `default: 0` and a
// number that carries the field's options again. A client reads that 0 as the field's
// default, and the model reads the description twice. So the string branch loses its
// default, and a union branch loses the description the union already carries.
//
// Vertex AI and Gemini read parameters as the OpenAPI 3.0 subset and refuse a schema
// whose keywords sit beside an untyped anyOf, so collapseUnion reduces single-type
// unions to a typed schema.
function mcpField(node: unknown, unionDescription?: unknown): unknown {
  if (Array.isArray(node)) return node.map((branch) => mcpField(branch, unionDescription));
  if (!isSchemaObject(node)) return node;
  const numericString =
    node.type === 'string' && (node.format === 'numeric' || node.format === 'integer');
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    // t.UnionEnum() sets `default: undefined`, which is not JSON.
    if (value === undefined) continue;
    if (key === 'nullable' && !('type' in node)) continue;
    if (key === 'description' && value === unionDescription) continue;
    if (key === 'default' && numericString && value === 0) continue;
    if ((key === 'properties' || key === 'patternProperties') && isSchemaObject(value)) {
      out[key] = Object.fromEntries(
        Object.entries(value).map(([name, field]) => [name, mcpField(field)]),
      );
    } else if (['anyOf', 'oneOf', 'allOf'].includes(key)) {
      out[key] = mcpField(value, node.description ?? unionDescription);
    } else if (['items', 'additionalProperties', 'not'].includes(key)) {
      out[key] = mcpField(value);
    } else {
      out[key] = value;
    }
  }
  return collapseUnion(out);
}

function mergeInputSchema(hooks: Record<string, unknown>, pathParams: string[]): McpInputSchema {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const key of ['params', 'query', 'body'] as const) {
    const schema = hooks[key] as SchemaShape | undefined;
    if (!schema) continue;
    // A body declared as a union arrives as anyOf/oneOf with no properties of its
    // own. Offer every branch's properties and require only what all of them do, so
    // the caller sees the discriminator; the route still validates the combination.
    const branches = schema.anyOf ?? schema.oneOf;
    const parts = schema.properties ? [schema] : (branches ?? []);
    let common: string[] | null = null;
    for (const part of parts) {
      if (!part.properties) continue;
      for (const [name, field] of Object.entries(part.properties)) {
        properties[name] = mcpField(field);
      }
      const names = Array.isArray(part.required) ? (part.required as string[]) : [];
      common = common === null ? names : common.filter((n) => names.includes(n));
    }
    if (common) required.push(...common);
  }
  for (const name of pathParams) {
    if (!(name in properties)) {
      properties[name] = { type: 'string' };
    }
    required.push(name);
  }
  return { type: 'object', properties, required: [...new Set(required)] };
}

// The tool table derived from an app's routes, built once per app and cached: routes
// are fixed after boot, so introspection runs on the first call only. Shared by the
// MCP endpoint and the internal agent runtime, which build their tools from the same
// table. Keyed by the app so a second app (a test's) gets its own table instead of
// inheriting whichever one was generated first.
const cache = new WeakMap<McpApp, McpRouteTool[]>();
export function routeTools(app: McpApp): McpRouteTool[] {
  let tools = cache.get(app);
  if (!tools) {
    tools = generateRouteTools(app);
    cache.set(app, tools);
  }
  return tools;
}

function generateRouteTools(app: McpApp): McpRouteTool[] {
  const tools: McpRouteTool[] = [];
  for (const route of app.routes) {
    const hooks = route.hooks as Record<string, unknown>;
    const detail = hooks.detail as
      | {
          summary?: string;
          description?: string;
          'x-mcp'?: {
            tool?: string;
            hints?: McpToolHints;
            images?: boolean;
            compact?: readonly string[];
          };
          'x-permission'?: Permission;
        }
      | undefined;
    const tool = detail?.['x-mcp']?.tool;
    if (!tool) continue;
    const pathParams = extractPathParams(route.path);
    const compact = detail?.['x-mcp']?.compact ?? null;
    const inputSchema = mergeInputSchema(hooks, pathParams);
    if (compact) {
      if (VIEW in inputSchema.properties) throw new Error(`${tool} has its own ${VIEW} argument`);
      inputSchema.properties[VIEW] = viewArgument(compact);
    }
    const output = outputSchema(hooks.response);
    const { additive = route.method === 'POST', ...declared } = detail?.['x-mcp']?.hints ?? {};
    // Every tool acts on this tracker's own data and reaches nothing outside it,
    // so openWorldHint is false throughout; the route may still override it.
    const hints = { ...methodAnnotations(route.method), openWorldHint: false, ...declared };
    const tier = tierOf(hints);
    tools.push({
      name: tool,
      // The MCP tool description is the full text an LLM reads to pick a tool.
      // Prefer the route's `description` (the long explanation); fall back to the
      // short `summary` (the OpenAPI title) and then the tool name.
      description: detail?.description ?? detail?.summary ?? tool,
      method: route.method,
      path: route.path,
      pathParams,
      hasBody: hooks.body != null,
      inputSchema,
      outputSchema: compact ? withCompact(output, compact) : output,
      permission: detail?.['x-permission'],
      images: detail?.['x-mcp']?.images === true,
      compact,
      tier,
      // MCP defines a write with destructiveHint false as one that only adds data.
      annotations: {
        title: detail?.summary ?? tool,
        ...hints,
        destructiveHint: tier === 'destructive' || (tier === 'write' && !additive),
      },
    });
  }
  return tools;
}
