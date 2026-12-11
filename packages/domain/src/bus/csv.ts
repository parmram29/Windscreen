/**
 * Minimal RFC 4180 CSV reader for GTFS files: quoted fields, escaped quotes, CRLF or LF line
 * endings and a UTF-8 byte-order mark. GTFS files are small, so the whole text is parsed at once.
 */
export function parseCsv(text: string): Record<string, string>[] {
  const rows = splitRows(text.startsWith('﻿') ? text.slice(1) : text);
  const header = rows.shift();
  if (header === undefined) return [];

  const columns = header.map((name) => name.trim());
  return rows
    .filter((row) => !(row.length === 1 && row[0] === ''))
    .map((row, index) => {
      if (row.length !== columns.length) {
        throw new Error(
          `Row ${String(index + 2)} has ${String(row.length)} fields; the header has ${String(columns.length)}`,
        );
      }
      return Object.fromEntries(columns.map((name, i) => [name, row[i] ?? '']));
    });
}

function splitRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text.charAt(i);
    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (inQuotes) throw new Error('CSV ends inside a quoted field');
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
