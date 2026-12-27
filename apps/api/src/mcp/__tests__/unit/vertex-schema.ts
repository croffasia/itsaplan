const TYPE_DEPENDENT_KEYWORDS = [
  'minimum',
  'maximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'format',
  'enum',
  'items',
  'properties',
  'nullable',
  'minItems',
  'maxItems',
];

export function vertexSchemaViolations(node: unknown, path = '$'): string[] {
  if (Array.isArray(node)) {
    return node.flatMap((item, index) => vertexSchemaViolations(item, `${path}[${index}]`));
  }
  if (typeof node !== 'object' || node === null) return [];
  const schema = node as Record<string, unknown>;
  const violations: string[] = [];
  if (Array.isArray(schema.type)) {
    violations.push(`${path}: array type`);
  }
  // Gemini refuses the whole request over one empty enum value, and `const` reaches it as an enum.
  if (schema.const === '' || (Array.isArray(schema.enum) && schema.enum.includes(''))) {
    violations.push(`${path}: empty enum value`);
  }
  if (!('type' in schema)) {
    for (const keyword of TYPE_DEPENDENT_KEYWORDS) {
      if (keyword in schema) violations.push(`${path}: ${keyword} without type`);
    }
  }
  for (const key of ['properties', 'patternProperties']) {
    const map = schema[key];
    if (typeof map === 'object' && map !== null && !Array.isArray(map)) {
      for (const [name, child] of Object.entries(map as Record<string, unknown>)) {
        violations.push(...vertexSchemaViolations(child, `${path}.${key}.${name}`));
      }
    }
  }
  for (const key of ['items', 'additionalProperties', 'not', 'anyOf', 'oneOf', 'allOf']) {
    if (key in schema) {
      violations.push(...vertexSchemaViolations(schema[key], `${path}.${key}`));
    }
  }
  return violations;
}
