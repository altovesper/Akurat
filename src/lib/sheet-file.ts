/** Writes a table as a real .xlsx workbook, without a library: a zip of five small XML files, stored uncompressed. */
export type Cell = string | number | null | undefined;

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const u16 = (n: number) => [n & 255, (n >>> 8) & 255];
const u32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];

export function zip(files: Array<[string, string]>, at: Date): Uint8Array {
  const text = new TextEncoder();
  const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1);
  const date = (Math.max(0, at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const [n, body] = [text.encode(name), text.encode(content)];
    // Version 2.0, UTF-8 names, stored as it is.
    const shared = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(time), ...u16(date), ...u32(crc32(body)), ...u32(body.length), ...u32(body.length), ...u16(n.length), ...u16(0)];
    const head = new Uint8Array([0x50, 0x4b, 3, 4, ...shared]);
    parts.push(head, n, body);
    index.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...shared, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), n);
    offset += head.length + n.length + body.length;
  }
  const size = index.reduce((sum, p) => sum + p.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(size), ...u32(offset), 0, 0]);
  const all = [...parts, ...index, end];
  const out = new Uint8Array(all.reduce((sum, p) => sum + p.length, 0));
  let i = 0;
  for (const p of all) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}

const safe = (v: string) =>
  v
    // Characters a workbook refuses.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const column = (n: number): string => (n < 26 ? '' : column(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** The first row is the heading: bold, kept in view, with filters. */
export function workbook(name: string, rows: Cell[][], at = new Date(), choices: Array<{ column: number; values: string[] }> = []): Uint8Array {
  const wide = Math.max(...rows.map((r) => r.length));
  const widths = Array.from({ length: wide }, (_, c) => Math.min(48, Math.max(9, ...rows.map((r) => String(r[c] ?? '').length + 3))));
  const cells = rows.map(
    (r, y) =>
      `<row r="${y + 1}">${r
        .map((v, x) => {
          const ref = `${column(x)}${y + 1}`;
          if (v === null || v === undefined || v === '') return '';
          if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${y ? '' : ' s="1"'}><is><t xml:space="preserve">${safe(String(v))}</t></is></c>`;
        })
        .join('')}</row>`,
  );
  const last = `${column(wide - 1)}${rows.length}`;
  // A list to choose from in every cell of a column. Such a sheet is for filling in, so what is typed stays as typed: 25% or 0,10.
  const lists = choices.length
    ? `<dataValidations count="${choices.length}">${choices.map((c) => `<dataValidation type="list" allowBlank="1" sqref="${column(c.column)}2:${column(c.column)}1000"><formula1>"${safe(c.values.join(','))}"</formula1></dataValidation>`).join('')}</dataValidations>`
    : '';
  return zip(
    [
      ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ['_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${safe(name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `${HEAD}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF5B2BE0"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" numFmtId="49" applyNumberFormat="1"/></cellXfs></styleSheet>`],
      ['xl/worksheets/sheet1.xml', `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"${choices.length ? ' style="2"' : ''}/>`).join('')}</cols><sheetData>${cells.join('')}</sheetData><autoFilter ref="A1:${last}"/>${lists}</worksheet>`],
    ],
    at,
  );
}

/** A page to print or to keep as a PDF, with the same rows. */
export function printable(title: string, about: string, rows: Cell[][]): string {
  const [head, ...body] = rows;
  const number = head.map((_, i) => body.some((r) => typeof r[i] === 'number'));
  const shown = (v: Cell) => (typeof v === 'number' ? v.toLocaleString('id-ID', { maximumFractionDigits: 1 }) : safe(String(v ?? '')));
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${safe(title)}</title><style>
@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{margin:0;font:10pt/1.4 Onest,Arial,sans-serif;color:#160a42;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font:800 17pt/1.2 Nunito,Arial,sans-serif;margin:0 0 2pt}p{margin:0 0 10pt;color:#5c5478}table{width:100%;border-collapse:collapse;font-size:8.5pt;font-variant-numeric:tabular-nums}
thead{display:table-header-group}th{background:#5b2be0;color:#fff;text-align:left;padding:5pt 6pt}td{padding:4pt 6pt;border-bottom:.6pt solid #d6cdee}tr{break-inside:avoid}tbody tr:nth-child(even){background:#f6f3fc}.r{text-align:right}
</style></head><body><h1>${safe(title)}</h1><p>${safe(about)}</p><table><thead><tr>${head.map((h, i) => `<th${number[i] ? ' class="r"' : ''}>${safe(String(h ?? ''))}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${head.map((_, i) => `<td${number[i] ? ' class="r"' : ''}>${shown(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
}

/** "Hasil AKURAT Exam, Tryout 3, 30 Des 2026": words in a file name, never codes. */
export const fileName = (...parts: Array<string | null | undefined>) =>
  [...parts, new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })]
    .filter(Boolean)
    .join(' - ')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 150);
