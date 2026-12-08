import { describe, it, expect } from 'bun:test';
import { sslFor } from '../../runtime/store';

describe('sslFor', () => {
  it('skips the certificate check where postgres.js skips it', () => {
    for (const mode of ['require', 'prefer', 'allow']) {
      expect(sslFor(`postgres://u:p@db:5432/app?sslmode=${mode}`)).toEqual({
        rejectUnauthorized: false,
      });
    }
    expect(sslFor('postgres://u:p@db:5432/app?ssl=require')).toEqual({
      rejectUnauthorized: false,
    });
  });

  it('leaves every other URL to pg', () => {
    expect(sslFor('postgres://u:p@db:5432/app')).toBeUndefined();
    expect(sslFor('postgres://u:p@db:5432/app?sslmode=verify-full')).toBeUndefined();
    expect(sslFor('postgres://u:p@db:5432/app?sslmode=disable')).toBeUndefined();
    expect(sslFor('postgres://u:p@db:5432/app?sslmode=require&sslrootcert=system')).toBeUndefined();
  });
});
