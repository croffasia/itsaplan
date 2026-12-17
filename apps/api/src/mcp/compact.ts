import { isRecord, type JsonSchema, type McpOutputSchema } from './result';

// A compact tool (mcpCompactTool) answers with the fields its route lists, so an agent does
// not spend its context on fields it did not ask for. The route never receives `view`.
export const VIEW = 'view';

export function viewArgument(fields: readonly string[]): JsonSchema {
  return {
    type: 'string',
    enum: ['compact', 'full'],
    description:
      `compact, the default, returns only ${fields.join(', ')}, and leaves out empty values. ` +
      'full returns every field.',
  };
}

function isEmpty(value: unknown): boolean {
  return value === null || (Array.isArray(value) && value.length === 0);
}

function compactRecord(data: unknown, fields: readonly string[]): unknown {
  if (!isRecord(data)) return data;
  return Object.fromEntries(
    fields
      .filter((field) => field in data && !isEmpty(data[field]))
      .map((field) => [field, data[field]]),
  );
}

export function toCompact(data: unknown, fields: readonly string[]): unknown {
  return Array.isArray(data)
    ? data.map((row) => compactRecord(row, fields))
    : compactRecord(data, fields);
}

// No field is required: the compact form leaves out empty values.
function compactRecordSchema(full: JsonSchema, fields: readonly string[]): JsonSchema {
  const properties = isRecord(full.properties) ? full.properties : {};
  return {
    type: 'object',
    properties: Object.fromEntries(
      fields.filter((field) => field in properties).map((field) => [field, properties[field]]),
    ),
  };
}

function compactSchema(full: JsonSchema, fields: readonly string[]): JsonSchema {
  if (full.type === 'array' && isRecord(full.items)) {
    return { type: 'array', items: compactRecordSchema(full.items, fields) };
  }
  return compactRecordSchema(full, fields);
}

// The data of each declared success status may be the compact or the full form. Only those
// branches carry a status `const`; the fallback and error branches stay as they are.
export function withCompact(schema: McpOutputSchema, fields: readonly string[]): McpOutputSchema {
  return {
    ...schema,
    anyOf: schema.anyOf.map((branch) => {
      const properties = branch.properties;
      if (
        !isRecord(properties) ||
        !isRecord(properties.status) ||
        typeof properties.status.const !== 'number' ||
        !isRecord(properties.data)
      ) {
        return branch;
      }
      const data = properties.data;
      return {
        ...branch,
        properties: { ...properties, data: { anyOf: [compactSchema(data, fields), data] } },
      };
    }),
  };
}
