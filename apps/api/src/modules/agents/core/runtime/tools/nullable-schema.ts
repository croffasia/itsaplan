// The route schemas the MCP endpoint serves spell a nullable field as
// { type: 'string', nullable: true } (mcp/generate.ts collapseUnion). `nullable` is OpenAPI
// 3.0's keyword and JSON Schema has none, so a model reads such a field as a plain string and
// writes the text "null" to clear it, which the route then refuses (a delegate id, say).
// The internal agents' tool schemas give the field the JSON Schema spelling, a type list
// with "null", which the model providers' schema converters read as nullable.
function isSchemaObject(node: unknown): node is Record<string, unknown> {
  return typeof node === 'object' && node !== null && !Array.isArray(node);
}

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
