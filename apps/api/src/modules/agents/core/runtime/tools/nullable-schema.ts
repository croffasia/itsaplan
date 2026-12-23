import { isSchemaObject } from '#mcp/generate';

// The MCP route schemas write a nullable field as { type: 'string', nullable: true }. `nullable`
// is not a JSON Schema keyword, so a model reads the field as string-only and sends the text
// "null" to clear it. Internal agents get the JSON Schema form, { type: ['string', 'null'] }.
export function restoreNullableTypes(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(restoreNullableTypes);
  if (!isSchemaObject(node)) return node;

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === 'properties' && isSchemaObject(value)) {
      out[key] = Object.fromEntries(
        Object.entries(value).map(([name, field]) => [name, restoreNullableTypes(field)]),
      );
    } else if (['items', 'additionalProperties', 'not', 'anyOf', 'oneOf', 'allOf'].includes(key)) {
      out[key] = restoreNullableTypes(value);
    } else {
      out[key] = value;
    }
  }

  if (out.nullable === true && typeof out.type === 'string' && out.type !== 'null') {
    const { nullable: _nullable, ...rest } = out;
    return { ...rest, type: [out.type, 'null'] };
  }
  return out;
}
