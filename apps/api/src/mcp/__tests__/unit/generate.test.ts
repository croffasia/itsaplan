import { describe, it, expect } from 'bun:test';
import { t } from 'elysia';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv';
import type { JsonSchemaType } from '@modelcontextprotocol/sdk/validation/types.js';
import { routeTools, mcpTool, type McpToolHints } from '../../generate';
import type { McpApp } from '../../types';
import { vertexSchemaViolations } from './vertex-schema';

// routeTools reads app.routes structurally, so a hand-built list of routes is
// enough here: no app, no database, no session.
function appWith(
  routes: Array<{ method: string; path: string; detail: Record<string, unknown> }>,
): McpApp {
  return {
    routes: routes.map((r) => ({ method: r.method, path: r.path, hooks: { detail: r.detail } })),
  } as unknown as McpApp;
}

function toolOf(method: string, hints?: McpToolHints) {
  const app = appWith([
    {
      method,
      path: '/things/:thingId',
      detail: { summary: 'A thing', ...mcpTool('a_tool', hints) },
    },
  ]);
  return routeTools(app)[0]!;
}

const annotationsOf = (method: string, hints?: McpToolHints) => toolOf(method, hints).annotations;

describe('mcp tool annotations', () => {
  it('marks a GET read-only', () => {
    expect(annotationsOf('GET')).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it('marks a DELETE destructive and idempotent', () => {
    expect(annotationsOf('DELETE')).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
    });
  });

  it('titles a tool with the summary of its route', () => {
    expect(annotationsOf('GET').title).toBe('A thing');
  });

  it('marks PUT and PATCH idempotent and destructive, and runs them as a write', () => {
    for (const method of ['PUT', 'PATCH']) {
      expect(toolOf(method)).toMatchObject({
        tier: 'write',
        annotations: { destructiveHint: true, idempotentHint: true },
      });
    }
  });

  it('marks a POST neither read-only nor idempotent', () => {
    expect(annotationsOf('POST')).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    });
  });

  it('never claims a tool reaches outside this tracker', () => {
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(annotationsOf(method).openWorldHint).toBe(false);
    }
  });

  // The cases the HTTP method gets wrong.
  it('runs a POST that revokes something as destructive', () => {
    expect(toolOf('POST', { destructiveHint: true })).toMatchObject({
      tier: 'destructive',
      annotations: { readOnlyHint: false, destructiveHint: true },
    });
  });

  it('marks a POST that changes existing data destructive, and runs it as a write', () => {
    expect(toolOf('POST', { additive: false })).toMatchObject({
      tier: 'write',
      annotations: { destructiveHint: true },
    });
    expect(annotationsOf('POST', { additive: false })).not.toHaveProperty('additive');
  });

  it('leaves a PUT that only adds unmarked', () => {
    expect(annotationsOf('PUT', { additive: true }).destructiveHint).toBe(false);
  });

  it('never marks a read-only tool destructive', () => {
    expect(toolOf('POST', { readOnlyHint: true, additive: false })).toMatchObject({
      tier: 'read',
      annotations: { readOnlyHint: true, destructiveHint: false },
    });
  });
});

describe('mcp tool table', () => {
  it('exposes only routes tagged with mcpTool', () => {
    const app = appWith([
      { method: 'GET', path: '/tagged', detail: { summary: 'Tagged', ...mcpTool('tagged') } },
      { method: 'GET', path: '/untagged', detail: { summary: 'Untagged' } },
    ]);
    expect(routeTools(app).map((t) => t.name)).toEqual(['tagged']);
  });

  it('requires every path param, even without an explicit params schema', () => {
    const app = appWith([
      {
        method: 'GET',
        path: '/projects/:projectKey/issues/:issueId',
        detail: { summary: 'Nested', ...mcpTool('nested') },
      },
    ]);
    const { inputSchema } = routeTools(app)[0]!;
    expect(inputSchema.required).toEqual(['projectKey', 'issueId']);
    expect(inputSchema.properties).toHaveProperty('projectKey');
  });

  it('prefers the long description over the summary', () => {
    const app = appWith([
      {
        method: 'GET',
        path: '/thing',
        detail: { summary: 'Short', description: 'The long one.', ...mcpTool('thing') },
      },
    ]);
    expect(routeTools(app)[0]!.description).toBe('The long one.');
  });
});

// Builds a route whose hooks carry the given schemas, the way a real route declares
// them, so the merged input schema can be read back off the generated tool.
function toolWith(hooks: Record<string, unknown>, method = 'DELETE') {
  const app = {
    routes: [
      {
        method,
        path: '/things/:thingId',
        hooks: { ...hooks, detail: { summary: 'A thing', ...mcpTool('a_tool') } },
      },
    ],
  } as unknown as McpApp;
  return routeTools(app)[0]!;
}

describe('mcp tool input schema', () => {
  // A body declared as a union has no properties of its own, so offering only the
  // top level left the caller unable to send the discriminator the route requires.
  it('offers every branch of a union body and requires what they share', () => {
    const tool = toolWith({
      body: {
        anyOf: [
          {
            type: 'object',
            properties: { mode: { const: 'move' }, targetId: { type: 'integer' } },
            required: ['mode', 'targetId'],
          },
          { type: 'object', properties: { mode: { const: 'delete' } }, required: ['mode'] },
        ],
      },
    });

    expect(Object.keys(tool.inputSchema.properties)).toEqual(
      expect.arrayContaining(['mode', 'targetId']),
    );
    expect(tool.inputSchema.required).toContain('mode');
    expect(tool.inputSchema.required).not.toContain('targetId');
  });

  it('normalizes link_document_issue params and body to typed numeric schemas', () => {
    const app = {
      routes: [
        {
          method: 'POST',
          path: '/projects/:projectKey/documents/:documentId/issues',
          hooks: {
            params: t.Object({ projectKey: t.String(), documentId: t.Numeric() }),
            body: t.Object({ issueId: t.Integer({ minimum: 1 }) }),
            detail: { summary: 'Link document to issue', ...mcpTool('link_document_issue') },
          },
        },
      ],
    } as unknown as McpApp;

    const tool = routeTools(app)[0]!;
    expect(tool.inputSchema.properties.documentId).toEqual({ type: 'number' });
    expect(tool.inputSchema.properties.issueId).toEqual({ type: 'integer', minimum: 1 });
    expect(vertexSchemaViolations(tool.inputSchema)).toEqual([]);

    const check = new AjvJsonSchemaValidator().getValidator(tool.inputSchema as JsonSchemaType);
    expect(check({ projectKey: 'MKT', documentId: 3, issueId: 7 }).valid).toBe(true);
    expect(check({ projectKey: 'MKT', documentId: '3', issueId: 7 }).valid).toBe(false);
    expect(check({ projectKey: 'MKT', documentId: 3, issueId: 0 }).valid).toBe(false);
  });

  it('keeps nullable fields accepting null with nullable only alongside a type', () => {
    const tool = toolWith({
      body: t.Object({
        typeId: t.Optional(t.Nullable(t.Integer())),
        tags: t.Optional(t.Array(t.Nullable(t.String()))),
        filter: t.Optional(t.Nullable(t.Union([t.Literal('all'), t.Literal('humans')]))),
        mixed: t.Optional(t.Nullable(t.Union([t.String(), t.Number()]))),
      }),
    });

    expect(tool.inputSchema.properties.typeId).toEqual({ type: 'integer', nullable: true });
    expect(tool.inputSchema.properties.tags).toEqual({
      type: 'array',
      items: { type: 'string', nullable: true },
    });
    expect(tool.inputSchema.properties.filter).toEqual({
      anyOf: [{ type: 'string', enum: ['all', 'humans'] }, { type: 'null' }],
    });
    expect(vertexSchemaViolations(tool.inputSchema)).toEqual([]);

    const check = new AjvJsonSchemaValidator().getValidator(tool.inputSchema as JsonSchemaType);
    expect(check({ thingId: 'a' }).valid).toBe(true);
    expect(
      check({ thingId: 'a', typeId: null, tags: [null, 'x'], filter: null, mixed: null }).valid,
    ).toBe(true);
    expect(check({ thingId: 'a', typeId: 4, filter: 'all', mixed: 'ok' }).valid).toBe(true);
    expect(check({ thingId: 'a', typeId: true }).valid).toBe(false);
    expect(check({ thingId: 'a', filter: 'other' }).valid).toBe(false);
  });

  // Elysia builds a numeric field as a numeric string with `default: 0` beside the number,
  // and repeats the field's options on the number, so a client saw a default of 0 and the
  // model read every description twice.
  it('describes a numeric field once and gives it only the default the route declares', () => {
    const tool = toolWith({
      query: t.Object({
        limit: t.Optional(t.Numeric({ description: 'Max results.' })),
        page: t.Optional(t.Numeric({ default: 1 })),
        typeId: t.Optional(t.Nullable(t.Integer({ description: 'Type id.' }))),
        newParentId: t.Optional(
          t.Numeric(t.Integer({ description: 'Issue id the subtasks move to.' })),
        ),
      }),
    });

    const schema = JSON.stringify(tool.inputSchema);
    expect(schema.match(/Max results\./g)).toHaveLength(1);
    expect(schema.match(/Type id\./g)).toHaveLength(1);
    expect(schema.match(/Issue id the subtasks move to\./g)).toHaveLength(1);
    expect(schema).not.toContain('"default":0');
    expect(tool.inputSchema.properties.limit).toEqual({
      type: 'number',
      description: 'Max results.',
    });
    expect(tool.inputSchema.properties.page).toEqual({ type: 'number', default: 1 });
    expect(tool.inputSchema.properties.typeId).toEqual({
      type: 'integer',
      description: 'Type id.',
      nullable: true,
    });
    expect(tool.inputSchema.properties.newParentId).toEqual({
      type: 'integer',
      description: 'Issue id the subtasks move to.',
    });

    const check = new AjvJsonSchemaValidator().getValidator(tool.inputSchema as JsonSchemaType);
    expect(check({ thingId: 'a', limit: 5, page: 2, typeId: null, newParentId: 9 }).valid).toBe(
      true,
    );
    expect(check({ thingId: 'a', limit: '5' }).valid).toBe(false);
  });

  it('produces Vertex-compatible schemas across representative TypeBox fields', () => {
    const tool = toolWith({
      body: t.Object({
        numeric: t.Numeric(),
        bounded: t.Integer({ minimum: 1, maximum: 100, multipleOf: 5, description: 'Step count.' }),
        nullableInt: t.Nullable(t.Integer({ minimum: 1, description: 'Limit or null.' })),
        nullableStr: t.Nullable(t.String({ maxLength: 64 })),
        mode: t.Union([t.Literal('soft'), t.Literal('hard')], { description: 'WIP mode.' }),
        ids: t.Array(t.Integer({ minimum: 1 })),
        nested: t.Object({
          label: t.String({ minLength: 1 }),
          priority: t.Union([t.Literal('low'), t.Literal('high')]),
          retries: t.Optional(t.Nullable(t.Integer({ minimum: 0 }))),
        }),
        metadata: t.Optional(t.Any()),
        stacked: t.Optional(t.Union([t.Boolean(), t.Literal('percent')])),
      }),
    });

    expect(tool.inputSchema.properties.numeric).toEqual({ type: 'number' });
    expect(tool.inputSchema.properties.bounded).toEqual({
      type: 'integer',
      minimum: 1,
      maximum: 100,
      multipleOf: 5,
      description: 'Step count.',
    });
    expect(tool.inputSchema.properties.nullableInt).toEqual({
      type: 'integer',
      minimum: 1,
      description: 'Limit or null.',
      nullable: true,
    });
    expect(tool.inputSchema.properties.nullableStr).toEqual({
      type: 'string',
      maxLength: 64,
      nullable: true,
    });
    expect(tool.inputSchema.properties.mode).toEqual({
      type: 'string',
      enum: ['soft', 'hard'],
      description: 'WIP mode.',
    });
    expect(tool.inputSchema.properties.ids).toEqual({
      type: 'array',
      items: { type: 'integer', minimum: 1 },
    });
    expect(tool.inputSchema.properties.metadata).toEqual({});
    expect(tool.inputSchema.properties.stacked).toEqual({
      anyOf: [{ type: 'boolean' }, { const: 'percent', type: 'string' }],
    });
    expect(vertexSchemaViolations(tool.inputSchema)).toEqual([]);

    const check = new AjvJsonSchemaValidator().getValidator(tool.inputSchema as JsonSchemaType);
    const validPayload = {
      thingId: 'a',
      numeric: 1.5,
      bounded: 10,
      nullableInt: null,
      nullableStr: null,
      mode: 'soft',
      ids: [1, 2],
      nested: { label: 'x', priority: 'high', retries: null },
      metadata: { any: true },
      stacked: 'percent',
    };
    expect(check(validPayload).valid).toBe(true);
    expect(check({ ...validPayload, bounded: 3 }).valid).toBe(false);
    expect(check({ ...validPayload, mode: 'invalid' }).valid).toBe(false);
    expect(check({ ...validPayload, ids: ['1'] }).valid).toBe(false);
  });

  it('reports whether the route declares a body, whatever the method', () => {
    expect(toolWith({ body: { type: 'object', properties: {} } }).hasBody).toBe(true);
    expect(toolWith({}, 'GET').hasBody).toBe(false);
  });
});
