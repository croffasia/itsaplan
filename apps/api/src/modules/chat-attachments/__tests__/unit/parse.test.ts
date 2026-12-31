import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  isTableFilename,
  MAX_IMPORT_ROWS,
  parseCsv,
  parseImportFile,
  parseTableFile,
} from '../../parse';

const textOnlyDocx = readFileSync(new URL('../fixtures/text-only.docx', import.meta.url));
const longCsv = Buffer.from(
  ['Task', ...Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `Task ${i}`)].join('\n'),
);

describe('csv parser', () => {
  it('reads quoted fields, escaped quotes, and blank lines', () => {
    const rows = parseCsv('a,b\r\n"1,5","say ""hi"""\r\n\r\n   , \r\nx,y\n');
    expect(rows).toEqual([
      ['a', 'b'],
      ['1,5', 'say "hi"'],
      ['x', 'y'],
    ]);
  });

  it('sniffs a semicolon delimiter', () => {
    expect(parseCsv('a;b\n1;2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('import file routing', () => {
  it('refuses an unsupported extension', async () => {
    await expect(parseImportFile(Buffer.from('x'), 'file.xls')).rejects.toThrow('Unsupported');
  });

  it('parses a csv buffer end to end', async () => {
    const parsed = await parseImportFile(Buffer.from('Task,Notes\nA,B'), 't.csv');
    expect(parsed.headers).toEqual(['Task', 'Notes']);
    expect(parsed.totalRows).toBe(1);
  });

  it('holds an import to the row limit and to a table', async () => {
    await expect(parseImportFile(longCsv, 'long.csv')).rejects.toThrow(
      `more than ${MAX_IMPORT_ROWS} rows`,
    );
    await expect(parseImportFile(textOnlyDocx, 'spec.docx')).rejects.toThrow('No table found');
  });

  it('reads a table of any length, and no table from a document without one', async () => {
    expect((await parseTableFile(longCsv, 'long.csv'))!.totalRows).toBe(MAX_IMPORT_ROWS + 1);
    expect(await parseTableFile(textOnlyDocx, 'spec.docx')).toBeNull();
  });

  it('reads a sheet with more rows than one function call takes arguments', async () => {
    const rows = 1_000_000;
    const lines = ['Task', ...Array.from({ length: rows }, (_, i) => `T${i}`)];
    const csv = Buffer.from(lines.join('\n'));
    expect((await parseTableFile(csv, 'huge.csv'))!.totalRows).toBe(rows);
  });

  it('knows which filenames parse into a table', () => {
    expect(isTableFilename('tasks.xlsx')).toBe(true);
    expect(isTableFilename('JIRA.CSV')).toBe(true);
    expect(isTableFilename('spec.docx')).toBe(true);
    expect(isTableFilename('server.log')).toBe(false);
  });
});
