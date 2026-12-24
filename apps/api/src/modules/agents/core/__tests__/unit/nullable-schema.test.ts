import { describe, it, expect } from 'bun:test';
import { restoreNullableTypes } from '../../runtime/tools/nullable-schema';

describe('restoreNullableTypes', () => {
  it('turns a nullable string into a string-or-null type list', () => {
    const schema = {
      type: 'object',
      properties: {
        delegateUserId: { type: 'string', nullable: true, description: 'An agent id, or null.' },
      },
    };
    expect(restoreNullableTypes(schema)).toEqual({
      type: 'object',
      properties: {
        delegateUserId: { type: ['string', 'null'], description: 'An agent id, or null.' },
      },
    });
  });

  it('does the same for a nullable integer and for fields nested in arrays and unions', () => {
    const schema = {
      type: 'object',
      properties: {
        cycleId: { type: 'integer', nullable: true },
        ids: { type: 'array', items: { type: 'string', nullable: true } },
        either: { anyOf: [{ type: 'string', nullable: true }, { type: 'number' }] },
      },
    };
    expect(restoreNullableTypes(schema)).toEqual({
      type: 'object',
      properties: {
        cycleId: { type: ['integer', 'null'] },
        ids: { type: 'array', items: { type: ['string', 'null'] } },
        either: { anyOf: [{ type: ['string', 'null'] }, { type: 'number' }] },
      },
    });
  });

  it('leaves fields that are not nullable, and real null unions, as they are', () => {
    const schema = {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'A title.' },
        note: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        kind: { type: 'string', enum: ['a', 'b'] },
      },
    };
    expect(restoreNullableTypes(schema)).toEqual(schema);
  });

  it('does not change the schema it is given', () => {
    const schema = { type: 'object', properties: { a: { type: 'string', nullable: true } } };
    restoreNullableTypes(schema);
    expect(schema.properties.a).toEqual({ type: 'string', nullable: true });
  });
});
