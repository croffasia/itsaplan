import { isRecord, type JsonSchema, type McpOutputSchema } from './result';

// An issue write answers an MCP call with the fields a caller acts on next. The
// description and the other fields the caller sent or does not need stay out: a
// column move would otherwise send a long description back on every call (#829).
// assigneeUserId is kept because a column can assign the issue on its own.
// movedByAutomation (update_issue only) is left out while it is empty.
const BRIEF_FIELDS = [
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

export function briefIssue(data: unknown): unknown {
  if (!isRecord(data)) return data;
  const brief = Object.fromEntries(
    BRIEF_FIELDS.filter((field) => field in data).map((field) => [field, data[field]]),
  );
  if (Array.isArray(brief.movedByAutomation) && brief.movedByAutomation.length === 0) {
    delete brief.movedByAutomation;
  }
  return brief;
}

function briefSchema(full: JsonSchema): JsonSchema {
  const properties = isRecord(full.properties) ? full.properties : {};
  const required = Array.isArray(full.required) ? full.required : [];
  const fields = BRIEF_FIELDS.filter((field) => field in properties);
  return {
    type: 'object',
    properties: Object.fromEntries(fields.map((field) => [field, properties[field]])),
    required: fields.filter((field) => field !== 'movedByAutomation' && required.includes(field)),
  };
}

// The data of each declared success status may be the short result or the full issue.
export function withBriefIssue(schema: McpOutputSchema): McpOutputSchema {
  return {
    ...schema,
    anyOf: schema.anyOf.map((branch) => {
      const properties = branch.properties;
      if (!isRecord(properties) || !isRecord(properties.data)) return branch;
      if (!isRecord(properties.ok) || properties.ok.const !== true) return branch;
      if (!isRecord(properties.status) || typeof properties.status.const !== 'number') {
        return branch;
      }
      const data = properties.data;
      return {
        ...branch,
        properties: { ...properties, data: { anyOf: [briefSchema(data), data] } },
      };
    }),
  };
}
