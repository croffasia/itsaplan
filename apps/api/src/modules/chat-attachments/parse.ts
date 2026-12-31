import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { getStorageSettings, MB } from '@repo/db';
import { HttpError } from '#shared/lib';

// Turns an uploaded file into a flat table: the first non-empty row is the header,
// everything after it is data. Only what reading and importing one need — no
// formatting, formulas, or multiple sheets; the first sheet wins.

export interface ParsedSheet {
  headers: string[];
  rows: string[][];
  totalRows: number;
  // The 1-based sheet row each entry of `rows` came from, blank rows included, so
  // a skipped row names the line the user sees in their spreadsheet. Optional so a
  // hand-built sheet can rely on the by-order fallback.
  rowNumbers?: number[];
}

// Bound on what one import may hold. A bigger file is refused at parse time rather
// than half-imported later.
export const MAX_IMPORT_ROWS = 1000;

// The extensions parseTableFile reads. An upload is not restricted to them — a
// chat attachment can be anything the instance accepts — but only these parse
// into a table.
export const TABLE_EXTENSIONS = ['.xlsx', '.csv', '.docx'] as const;

export function isTableFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return TABLE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return '';
  if (typeof value === 'object' && 'richText' in value)
    return ((value.richText as { text?: string }[]) ?? []).map((part) => part.text ?? '').join('');
  if (typeof value === 'object' && 'text' in value) return String(value.text ?? '');
  if (typeof value === 'object' && 'result' in value) return String(value.result ?? '');
  const text = String(value);
  return text === 'undefined' || text === 'null' ? '' : text;
}

async function parseXlsx(bytes: Buffer): Promise<ParsedSheet> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  } catch {
    throw new HttpError(400, 'The file is not a readable .xlsx workbook');
  }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new HttpError(400, 'The workbook has no sheets');

  const table: string[][] = [];
  sheet.eachRow((row) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell) => {
      const col = Number(cell.col);
      cells[col - 1] = cellText(cell.value);
    });
    for (let i = 0; i < cells.length; i++) cells[i] ??= '';
    table.push(cells);
  });
  return fromTable(table, 'The sheet is empty');
}

// Reads CSV with comma or semicolon delimiters, quoted fields, and escaped quotes.
// Small enough to own here: the alternatives either bring the whole SheetJS package
// (whose npm build has known advisories) or mis-handle quoting.
export function parseCsv(text: string): string[][] {
  const delimiter = sniffDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === '') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function sniffDelimiter(text: string): ',' | ';' {
  const head = text.slice(0, text.indexOf('\n') === -1 ? text.length : text.indexOf('\n'));
  const commas = (head.match(/,/g) ?? []).length;
  const semicolons = (head.match(/;/g) ?? []).length;
  return semicolons > commas ? ';' : ',';
}

// Reads the first table out of mammoth's HTML through the built-in HTMLRewriter:
// a real parser, so no tag stripping or entity unescaping happens here — text
// chunks already arrive decoded.
// Decodes the handful of entities mammoth emits, in one pass over a lookup table:
// nothing is re-scanned after replacement, so an encoded ampersand can never
// turn into the start of another entity.
function decodeEntities(text: string): string {
  return text.replace(
    /&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi,
    (entity: string, name: string): string => {
      const lower = name.toLowerCase();
      if (lower === 'amp') return '&';
      if (lower === 'lt') return '<';
      if (lower === 'gt') return '>';
      if (lower === 'quot') return '"';
      if (lower === 'apos') return "'";
      if (lower === 'nbsp') return ' ';
      const code = lower.startsWith('#x')
        ? parseInt(lower.slice(2), 16)
        : parseInt(lower.slice(1), 10);
      return Number.isNaN(code) ? entity : String.fromCodePoint(code);
    },
  );
}

// null when the document holds no table: a reader then wants its text, an import a table.
async function parseDocx(bytes: Buffer): Promise<ParsedSheet | null> {
  let html: string;
  try {
    ({ value: html } = await mammoth.convertToHtml({ buffer: bytes }));
  } catch {
    throw new HttpError(400, 'The file is not a readable .docx document');
  }

  const rows: string[][] = [];
  let row: string[] | null = null;
  let cell: string | null = null;

  function endCell(): void {
    if (row !== null && cell !== null) row.push(decodeEntities(cell.replace(/\s+/g, ' ').trim()));
    cell = null;
  }
  function endRow(): void {
    endCell();
    if (row !== null && row.some((value) => value !== '')) rows.push(row);
    row = null;
  }

  try {
    // Draining the body is what runs the handlers.
    await new HTMLRewriter()
      .on('tr', {
        element() {
          endRow();
          row = [];
        },
      })
      .on('br', {
        element() {
          if (cell !== null) cell += ' ';
        },
      })
      .on('td, th', {
        element() {
          if (row === null) row = [];
          endCell();
          cell = '';
        },
        text(text) {
          if (cell !== null) cell += text.text;
        },
      })
      .transform(new Response(html))
      .arrayBuffer();
  } catch {
    throw new HttpError(400, 'The file is not a readable .docx document');
  }
  endRow();

  if (rows.length === 0) return null;
  return fromTable(rows, 'The table in the document is empty');
}

// The text of a .docx file, for a reader of a document that holds no table.
export async function docxText(bytes: Buffer): Promise<string> {
  try {
    return (await mammoth.extractRawText({ buffer: bytes })).value;
  } catch {
    throw new HttpError(400, 'The file is not a readable .docx document');
  }
}

// Takes raw grid rows, makes the first non-empty one the header, and keeps the
// rest that carry any value. Kept rows remember their grid position so skips can
// name the row the spreadsheet shows.
function fromTable(table: string[][], emptyMessage: string): ParsedSheet {
  const firstRow = table.findIndex((row) => row.some((cell) => cell.trim() !== ''));
  if (firstRow === -1) throw new HttpError(400, emptyMessage);

  // Not Math.max(...): a long sheet has more rows than one call takes as arguments.
  const width = table.reduce((max, row) => Math.max(max, row.length), 0);
  const headers = table[firstRow].map((cell) => cell.trim());
  while (headers.length < width) headers.push('');

  const kept: { row: string[]; sheetRow: number }[] = [];
  for (let i = firstRow + 1; i < table.length; i++) {
    if (!table[i].some((cell) => cell.trim() !== '')) continue;
    const filled = table[i].map((cell) => cell.trim());
    while (filled.length < width) filled.push('');
    kept.push({ row: filled, sheetRow: i + 1 });
  }
  return {
    headers,
    rows: kept.map((entry) => entry.row),
    totalRows: kept.length,
    rowNumbers: kept.map((entry) => entry.sheetRow),
  };
}

// A .xlsx or .docx file is a zip archive, and a small one can unpack to gigabytes, which
// the parsers would hold in memory. They unpack it with JSZip, so it is unpacked here
// first as a stream with the same reader, and refused once its content passes the
// instance's attachment size limit.
async function assertUnpackedSize(bytes: Buffer): Promise<void> {
  const { maxAttachmentMb } = await getStorageSettings();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    return; // The parser reports a file that is not a zip archive.
  }
  let unpacked = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    await new Promise<void>((resolve, reject) => {
      const stream = entry.nodeStream('nodebuffer');
      stream.on('data', (chunk: Buffer) => {
        unpacked += chunk.length;
        if (unpacked <= maxAttachmentMb * MB) return;
        stream.pause();
        reject(new HttpError(413, `The file unpacks to more than ${maxAttachmentMb} MB`));
      });
      stream.on('end', resolve);
      stream.on('error', reject);
    });
  }
}

// The table of a file, whatever its length; null for a .docx without a table.
export async function parseTableFile(bytes: Buffer, filename: string): Promise<ParsedSheet | null> {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csv'))
    return fromTable(parseCsv(bytes.toString('utf8')), 'The CSV file is empty');
  if (lower.endsWith('.xlsx') || lower.endsWith('.docx')) await assertUnpackedSize(bytes);
  if (lower.endsWith('.xlsx')) return parseXlsx(bytes);
  if (lower.endsWith('.docx')) return parseDocx(bytes);
  throw new HttpError(
    400,
    'Unsupported file type. Use .xlsx, .csv, or .docx (an old .xls file can be saved as .xlsx).',
  );
}

// The table an import is made from: the import limits apply here only, so reading a
// long sheet or a document without a table still works.
export async function parseImportFile(bytes: Buffer, filename: string): Promise<ParsedSheet> {
  const parsed = await parseTableFile(bytes, filename);
  if (!parsed) {
    throw new HttpError(
      400,
      'No table found in the document. Put the tasks in a table, or use .xlsx/.csv.',
    );
  }
  if (parsed.totalRows > MAX_IMPORT_ROWS) {
    throw new HttpError(400, `The file holds more than ${MAX_IMPORT_ROWS} rows; split it first.`);
  }
  return parsed;
}
