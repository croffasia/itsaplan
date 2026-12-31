import type { z } from 'zod';
import { collapseNumericSchema } from './numeric-schema';
import { restoreNullableTypes } from './nullable-schema';

// Mastra accepts a JSON Schema wrapped in the ai-sdk schema protocol: an object carrying
// Symbol.for("vercel.ai.schema") alongside the raw schema. Using the global registry symbol
// lets an object built here be recognised by the ai-sdk copy bundled inside Mastra.
const AI_SDK_SCHEMA = Symbol.for('vercel.ai.schema');

interface AiSdkJsonSchema {
  [AI_SDK_SCHEMA]: true;
  _type: undefined;
  jsonSchema: Record<string, unknown>;
  validate: undefined;
}

export function jsonSchemaInput(
  schema: Record<string, unknown>,
): z.ZodType<Record<string, unknown>> {
  const normalized = collapseNumericSchema(restoreNullableTypes(schema as never)) as Record<
    string,
    unknown
  >;
  return {
    [AI_SDK_SCHEMA]: true,
    _type: undefined,
    jsonSchema: normalized,
    validate: undefined,
  } as unknown as z.ZodType<Record<string, unknown>>;
}

export function extractJsonSchema(schema: unknown): Record<string, unknown> | null {
  if (schema && typeof schema === 'object' && AI_SDK_SCHEMA in schema) {
    return (schema as AiSdkJsonSchema).jsonSchema;
  }
  return null;
}
