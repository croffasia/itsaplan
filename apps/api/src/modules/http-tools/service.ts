import { and, eq, ilike, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { agentTool, db, httpTool, integrationCredential } from '@repo/db';
import { HttpError, iso, rethrowDuplicate } from '#shared/lib';
import { editionOn } from '#shared/edition';
import type { SourceTool, ToolSource } from '#modules/agents/tools/extension';
import { getCredentialById } from '#modules/agents/integrations/service';
import type { HttpToolParam } from './model';
import { HTTP_SERVICE_KEY, sendRequest } from './request';

// A team's own tools, each one request to an HTTP service credential of the team. The tool
// is listed and enabled on agents through a configured tool keyed `http:<id>`, which also
// binds the credential, so the core lists, enables and deletes it as it does the catalog's.

export const HTTP_SOURCE_KEY = 'http';

type HttpToolRow = typeof httpTool.$inferSelect;

export interface HttpToolInput {
  name: string;
  label: string;
  description: string;
  method: string;
  path: string;
  params: HttpToolParam[];
}

function toDto(row: HttpToolRow, credential: { id: number | null; label: string | null }) {
  return {
    id: row.id,
    agentToolId: row.agentToolId,
    credentialId: credential.id,
    credentialLabel: credential.label,
    name: row.name,
    label: row.label,
    description: row.description,
    method: row.method,
    path: row.path,
    params: row.params as HttpToolParam[],
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

// A path parameter is the only way to fill `{name}`, so each one the path names must be
// one, and each path parameter must be named in the path.
function assertParams(path: string, params: HttpToolParam[], method: string): void {
  // The URL parser resolves dot segments, which would take the request out of the base
  // URL's path, such as from /v1/readonly to /admin.
  if (
    path
      .split(/[/?#]/)
      .some((segment) => /^(\.|%2e){1,2}$/i.test(segment) || segment.includes('\\'))
  ) {
    throw new HttpError(400, 'The path cannot hold a . or .. segment or a backslash.');
  }
  const names = new Set<string>();
  for (const param of params) {
    if (names.has(param.name)) throw new HttpError(400, `Parameter ${param.name} is listed twice.`);
    names.add(param.name);
    if (param.in === 'body' && method === 'GET') {
      throw new HttpError(400, `A GET request has no body: move ${param.name} to the query.`);
    }
  }
  const inPath = new Set([...path.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]!));
  for (const name of inPath) {
    if (!params.some((p) => p.name === name && p.in === 'path')) {
      throw new HttpError(400, `The path names {${name}}: add it as a path parameter.`);
    }
  }
  for (const param of params) {
    if (param.in === 'path' && !inPath.has(param.name)) {
      throw new HttpError(
        400,
        `Path parameter ${param.name} is not in the path as {${param.name}}.`,
      );
    }
    if (param.in === 'path' && !param.required) {
      throw new HttpError(400, `Path parameter ${param.name} must be required.`);
    }
  }
}

async function assertServiceCredential(credentialId: number, teamId: number): Promise<void> {
  const credential = await getCredentialById(credentialId, teamId);
  if (!credential || credential.integrationKey !== HTTP_SERVICE_KEY) {
    throw new HttpError(400, 'Pick an HTTP service credential of the team.');
  }
}

function selectTools() {
  return db
    .select({
      tool: httpTool,
      credentialId: agentTool.credentialId,
      label: integrationCredential.label,
    })
    .from(httpTool)
    .innerJoin(agentTool, eq(agentTool.id, httpTool.agentToolId))
    .leftJoin(integrationCredential, eq(integrationCredential.id, agentTool.credentialId));
}

export async function getHttpTool(teamId: number, agentToolId: number) {
  const [row] = await selectTools().where(
    and(eq(httpTool.teamId, teamId), eq(httpTool.agentToolId, agentToolId)),
  );
  return row ? toDto(row.tool, { id: row.credentialId, label: row.label }) : null;
}

export async function createHttpTool(
  teamId: number,
  input: HttpToolInput & { credentialId: number },
) {
  assertParams(input.path, input.params, input.method);
  await assertServiceCredential(input.credentialId, teamId);
  try {
    const agentToolId = await db.transaction(async (tx) => {
      // The key needs the tool's id, which the insert gives. The placeholder is unique so two
      // creates on one credential do not collide on it.
      const [listed] = await tx
        .insert(agentTool)
        .values({
          teamId,
          toolKey: `${HTTP_SOURCE_KEY}:new-${crypto.randomUUID()}`,
          credentialId: input.credentialId,
        })
        .returning({ id: agentTool.id });
      const [row] = await tx
        .insert(httpTool)
        .values({ teamId, agentToolId: listed!.id, ...input })
        .returning({ id: httpTool.id });
      await tx
        .update(agentTool)
        .set({ toolKey: `${HTTP_SOURCE_KEY}:${row!.id}` })
        .where(eq(agentTool.id, listed!.id));
      return listed!.id;
    });
    return (await getHttpTool(teamId, agentToolId))!;
  } catch (err) {
    rethrowDuplicate(err, 'HTTP tool');
  }
}

export async function updateHttpTool(
  teamId: number,
  agentToolId: number,
  patch: Partial<HttpToolInput>,
) {
  const [current] = await db
    .select()
    .from(httpTool)
    .where(and(eq(httpTool.teamId, teamId), eq(httpTool.agentToolId, agentToolId)));
  if (!current) return null;
  const next = {
    ...current,
    ...patch,
    params: patch.params ?? (current.params as HttpToolParam[]),
  };
  assertParams(next.path, next.params, next.method);
  try {
    await db
      .update(httpTool)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(httpTool.id, current.id));
  } catch (err) {
    rethrowDuplicate(err, 'HTTP tool');
  }
  return getHttpTool(teamId, agentToolId);
}

// JSON Schema types for the model, built from the parameters the team listed.
function inputSchemaOf(params: HttpToolParam[]): z.ZodType {
  const shape: Record<string, z.ZodType> = {};
  for (const param of params) {
    let field: z.ZodType =
      param.type === 'number' ? z.number() : param.type === 'boolean' ? z.boolean() : z.string();
    if (param.description) field = field.describe(param.description);
    shape[param.name] = param.required ? field : field.optional();
  }
  return z.object(shape);
}

function sourceTool(row: HttpToolRow): SourceTool {
  const params = row.params as HttpToolParam[];
  return {
    name: row.name,
    label: row.label,
    description: row.description,
    // Off with the edition: the tool stays listed and enabled, and no agent gets it.
    supported: editionOn(),
    inputSchema: inputSchemaOf(params),
    execute: (input, call) => sendRequest(call.credential, { ...row, params }, input),
  };
}

export const httpToolSource: ToolSource = {
  key: HTTP_SOURCE_KEY,
  tools: async (teamId, rows) => {
    if (rows.length === 0) return new Map();
    const found = await db
      .select()
      .from(httpTool)
      .where(
        and(
          eq(httpTool.teamId, teamId),
          inArray(
            httpTool.agentToolId,
            rows.map((row) => row.id),
          ),
        ),
      );
    return new Map(found.map((row) => [row.agentToolId, sourceTool(row)]));
  },
  search: async (teamId, text) => {
    const like = `%${text}%`;
    const found = await db
      .select({ toolKey: agentTool.toolKey })
      .from(httpTool)
      .innerJoin(agentTool, eq(agentTool.id, httpTool.agentToolId))
      .where(
        and(
          eq(httpTool.teamId, teamId),
          or(
            ilike(httpTool.label, like),
            ilike(httpTool.description, like),
            ilike(httpTool.name, like),
          ),
        ),
      );
    return found.map((row) => row.toolKey);
  },
};
