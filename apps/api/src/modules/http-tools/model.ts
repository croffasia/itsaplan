import { t } from 'elysia';

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export const PARAM_PLACES = ['path', 'query', 'body'] as const;
export const PARAM_TYPES = ['string', 'number', 'boolean'] as const;

const Param = t.Object({
  name: t.String({ minLength: 1, maxLength: 64, pattern: '^[A-Za-z_][A-Za-z0-9_]*$' }),
  in: t.UnionEnum([...PARAM_PLACES]),
  type: t.UnionEnum([...PARAM_TYPES]),
  required: t.Boolean(),
  description: t.String({ maxLength: 500 }),
});

export type HttpToolParam = typeof Param.static;

export const createHttpToolBody = t.Object({
  credentialId: t.Number({ description: 'An HTTP service credential of the team.' }),
  name: t.String({
    minLength: 1,
    maxLength: 64,
    pattern: '^[a-z][a-z0-9_]*$',
    description: 'The name the model calls the tool by: lowercase letters, digits, underscores.',
  }),
  label: t.String({ minLength: 1, maxLength: 120 }),
  description: t.String({ minLength: 1, maxLength: 1000 }),
  // t.UnionEnum defaults to its first value: without `default: undefined` a partial update
  // that leaves the method out would set it to GET.
  method: t.UnionEnum([...HTTP_METHODS], { default: undefined }),
  path: t.String({
    maxLength: 500,
    pattern: '^/',
    description: "Appended to the credential's base URL. `{name}` takes a path parameter.",
  }),
  params: t.Array(Param, { maxItems: 30 }),
});

export const updateHttpToolBody = t.Partial(t.Omit(createHttpToolBody, ['credentialId']));

export const HttpToolResponse = t.Object({
  id: t.Number(),
  agentToolId: t.Number(),
  credentialId: t.Nullable(t.Number()),
  credentialLabel: t.Nullable(t.String()),
  name: t.String(),
  label: t.String(),
  description: t.String(),
  method: t.String(),
  path: t.String(),
  params: t.Array(Param),
  createdAt: t.String(),
  updatedAt: t.String(),
});

// An HTTP tool is named by the configured tool that lists it, the id the tool list shows.
export const httpToolParams = t.Object({
  teamId: t.Numeric(),
  agentToolId: t.Numeric({ description: 'Configured tool id from list_configured_tools.' }),
});
