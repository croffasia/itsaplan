import { isRecord, type JsonSchema, type McpOutputSchema } from './result';

// An issue write answers an MCP call with the fields a caller acts on next, so a column
// move does not send the description back. assigneeUserId is kept because a column can
// assign the issue on its own. movedByAutomation (update_issue only) is left out while
// it is empty.
const SHORT_FIELDS = [
  'id',
  'identifier',
  'columnId',
  'assigneeUserId',
  'updatedAt',
  'movedByAutomation',
] as const;

// The argument that asks for the full issue, which the route never receives.
export const RETURN_ISSUE = 'returnIssue';

export const returnIssueArgument = {
  type: 'boolean',
  description: 'Return the full issue instead of the short result.',
};

export function toShortIssue(data: unknown): unknown {
  if (!isRecord(data)) return data;
  const short = Object.fromEntries(
    SHORT_FIELDS.filter((field) => field in data).map((field) => [field, data[field]]),
  );
  if (Array.isArray(short.movedByAutomation) && short.movedByAutomation.length === 0) {
    delete short.movedByAutomation;
  }
  return short;
}

function shortSchema(full: JsonSchema): JsonSchema {
  const properties = isRecord(full.properties) ? full.properties : {};
  const required = Array.isArray(full.required) ? full.required : [];
  const fields = SHORT_FIELDS.filter((field) => field in properties);
  return {
    type: 'object',
    properties: Object.fromEntries(fields.map((field) => [field, properties[field]])),
    required: fields.filter((field) => field !== 'movedByAutomation' && required.includes(field)),
  };
}

// The data of each declared success status may be the short result or the full issue.
// Only those branches carry a status `const`; the fallback and error branches stay as they are.
export function withShortIssue(schema: McpOutputSchema): McpOutputSchema {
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
        properties: { ...properties, data: { anyOf: [shortSchema(data), data] } },
      };
    }),
  };
}
