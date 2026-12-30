import { zip } from './sheet-file';

/** Reads questions from CSV, Excel and Word without a library, in the browser. Every format gives the same rows. */
export interface Filled {
  text: string;
  images: Blob[];
  tables: string[][][];
}
export interface FileRow {
  /** Where to look in the file when something is wrong: "Baris 4" or "Soal 2". */
  at: string;
  cells: Map<string, Filled>;
}
export class UnreadableFile extends Error {}

export const key = (label: string) => label.toLowerCase().replace(/[^a-z0-9]/g, '');
const empty = (): Filled => ({ text: '', images: [], tables: [] });
const tidy = (text: string) =>
  text
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/* ---- CSV ---- */
export function csvRows(source: string): string[][] {
  const text = source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const first = text.slice(0, text.indexOf('\n') < 0 ? undefined : text.indexOf('\n'));
  const mark = [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') (cell += '"'), i++;
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === mark) rows.at(-1)!.push(cell), (cell = '');
    else if (c === '\n') rows.at(-1)!.push(cell), rows.push([]), (cell = '');
    else cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows;
}

/* ---- zipped XML, which is what .xlsx and .docx are ---- */
type Parts = Map<string, Uint8Array>;
async function unzip(buffer: ArrayBuffer): Promise<Parts> {
  const [bytes, view] = [new Uint8Array(buffer), new DataView(buffer)];
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new UnreadableFile('Berkasnya rusak atau bukan Excel dan Word. Simpan ulang sebagai .xlsx atau .docx.');
  const parts: Parts = new Map();
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const [method, size, name, extra, note, start] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)];
    const path = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name));
    const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
    const raw = bytes.slice(from, from + size);
    if (/\.(xml|rels|png|jpe?g|gif|webp)$/i.test(path)) parts.set(path, method === 8 ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : raw);
    at += 46 + name + extra + note;
  }
  return parts;
}
const xml = (parts: Parts, path: string) => {
  const bytes = parts.get(path);
  return bytes ? new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml') : null;
};
const kids = (node: Element | Document, name?: string) => Array.from(node.children).filter((c) => !name || c.localName === name);
const all = (node: Element | Document, name: string) => Array.from(node.getElementsByTagNameNS('*', name));
const attr = (node: Element | undefined, name: string) => Array.from(node?.attributes ?? []).find((a) => a.localName === name)?.value ?? '';
/** Where each relation of a part points to, from the root of the file. */
function links(parts: Parts, path: string): Map<string, string> {
  const [folder, file] = [path.slice(0, path.lastIndexOf('/') + 1), path.slice(path.lastIndexOf('/') + 1)];
  const rels = xml(parts, `${folder}_rels/${file}.rels`);
  return new Map(rels ? all(rels, 'Relationship').map((r) => [attr(r, 'Id'), new URL(attr(r, 'Target'), `http://x/${folder}`).pathname.slice(1)]) : []);
}
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const picture = (parts: Parts, path: string | undefined) => {
  const bytes = path ? parts.get(path) : undefined;
  return bytes ? new Blob([bytes as BlobPart], { type: TYPES[path!.split('.').at(-1)!.toLowerCase()] }) : null;
};

const SMALL: Record<'subscript' | 'superscript', [string, string]> = { subscript: ['0123456789+-', '₀₁₂₃₄₅₆₇₈₉₊₋'], superscript: ['0123456789+-', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'] };
/** H₂O keeps its small two. Letters have no such signs, so those become a formula. */
function shifted(text: string, how: string): string {
  const signs = SMALL[how as keyof typeof SMALL];
  if (!signs || !text.trim()) return text;
  const small = Array.from(text.replace(/[−–]/g, '-'), (c) => (c === ' ' ? c : signs[1][signs[0].indexOf(c)]));
  return small.every(Boolean) ? small.join('') : `$${how === 'subscript' ? '_' : '^'}{${text.trim()}}$`;
}

/* ---- Excel ---- */
function runs(node: Element): string {
  return kids(node)
    .map((c) => (c.localName === 't' ? c.textContent : c.localName === 'r' ? shifted(all(c, 't').map((t) => t.textContent).join(''), attr(all(c, 'vertAlign')[0], 'val')) : ''))
    .join('');
}
const place = (ref: string) => {
  const [, letters, row] = /^([A-Z]+)(\d+)$/.exec(ref) ?? ['', 'A', '1'];
  return [Number(row) - 1, Array.from(letters).reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1] as const;
};
function excelTable(parts: Parts): Filled[][] {
  const book = xml(parts, 'xl/workbook.xml');
  const sheet = book && links(parts, 'xl/workbook.xml').get(attr(all(book, 'sheet')[0], 'id'));
  const page = sheet && xml(parts, sheet);
  if (!page) throw new UnreadableFile('Lembar pertama di berkas Excel ini tidak bisa dibaca.');
  const strings = xml(parts, 'xl/sharedStrings.xml');
  const shared = strings ? all(strings, 'si').map(runs) : [];
  const rows: Filled[][] = [];
  const cell = (r: number, c: number) => ((rows[r] ??= [])[c] ??= empty());
  for (const c of all(page, 'c')) {
    const [row, col] = place(attr(c, 'r'));
    const kind = attr(c, 't');
    const value = kids(c, 'v')[0]?.textContent ?? '';
    const text = kind === 's' ? shared[Number(value)] : kind === 'inlineStr' ? runs(kids(c, 'is')[0]) : value && Number.isFinite(Number(value)) ? String(Number(Number(value).toPrecision(12))).replace('.', ',') : value;
    if (text) cell(row, col).text = tidy(text);
  }
  // A picture belongs to the cell its top left corner lies in.
  for (const drawing of all(page, 'drawing')) {
    const path = links(parts, sheet).get(attr(drawing, 'id'));
    const art = path && xml(parts, path);
    if (!art) continue;
    const targets = links(parts, path);
    for (const anchor of kids(art.documentElement)) {
      const from = kids(anchor, 'from')[0];
      const image = picture(parts, targets.get(attr(all(anchor, 'blip')[0], 'embed')));
      if (from && image) cell(Number(kids(from, 'row')[0]?.textContent), Number(kids(from, 'col')[0]?.textContent)).images.push(image);
    }
  }
  return rows;
}

/* ---- Word ---- */
/** An equation typed in Word, written as LaTeX. */
export function equation(node: Element): string {
  const inside = (name: string) => kids(node, name).map(equation).join('');
  const property = (name: string) => attr(all(kids(node)[0] ?? node, name)[0], 'val');
  switch (node.localName) {
    case 't':
      return (node.textContent ?? '').replace(/[%#&]/g, '\\$&');
    case 'f':
      return `\\frac{${inside('num')}}{${inside('den')}}`;
    case 'sSup':
      return `{${inside('e')}}^{${inside('sup')}}`;
    case 'sSub':
      return `{${inside('e')}}_{${inside('sub')}}`;
    case 'sSubSup':
      return `{${inside('e')}}_{${inside('sub')}}^{${inside('sup')}}`;
    case 'rad':
      return inside('deg') ? `\\sqrt[${inside('deg')}]{${inside('e')}}` : `\\sqrt{${inside('e')}}`;
    case 'nary': {
      const sign = ({ '∑': '\\sum', '∏': '\\prod' } as Record<string, string>)[property('chr')] ?? '\\int';
      return `${sign}_{${inside('sub')}}^{${inside('sup')}}{${inside('e')}}`;
    }
    case 'd': {
      const [open, close] = [property('begChr') || '(', property('endChr') || ')'].map((c) => c.replace(/[{}]/, '\\$&'));
      return `\\left${open}${kids(node, 'e').map(equation).join(',')}\\right${close}`;
    }
    case 'func':
      return `\\operatorname{${inside('fName')}}{${inside('e')}}`;
    case 'bar':
      return `\\overline{${inside('e')}}`;
    case 'limLow':
      return `\\underset{${inside('lim')}}{${inside('e')}}`;
    case 'm':
      return `\\begin{matrix}${kids(node, 'mr').map((r) => kids(r, 'e').map(equation).join(' & ')).join(' \\\\ ')}\\end{matrix}`;
    default:
      return /Pr$/.test(node.localName) ? '' : kids(node).map(equation).join('');
  }
}
function wordCell(cell: Element, parts: Parts, targets: Map<string, string>): Filled {
  const out = empty();
  const words = (node: Element): string => {
    switch (node.localName) {
      case 'oMathPara':
      case 'oMath': {
        const tex = equation(node).trim();
        return tex ? `$${tex}$` : '';
      }
      case 'r':
        return shifted(kids(node).map(words).join(''), attr(all(kids(node, 'rPr')[0] ?? node, 'vertAlign')[0], 'val'));
      case 't':
        return node.textContent ?? '';
      case 'tab':
        return ' ';
      case 'br':
      case 'cr':
        return '\n';
      // The older copy of a drawing, kept for old versions of Word.
      case 'Fallback':
      case 'del':
      case 'rPr':
      case 'pPr':
        return '';
      case 'blip':
      case 'imagedata': {
        const image = picture(parts, targets.get(attr(node, 'embed') || attr(node, 'id')));
        if (image) out.images.push(image);
        return '';
      }
      default:
        return kids(node).map(words).join('');
    }
  };
  const lines: string[] = [];
  for (const part of kids(cell)) {
    if (part.localName === 'tbl') out.tables.push(kids(part, 'tr').map((r) => kids(r, 'tc').map((c) => wordCell(c, parts, targets).text)));
    else lines.push(words(part));
  }
  out.text = tidy(lines.join('\n'));
  return out;
}
/** Every question is a table with the names of its parts at the left. */
function wordRows(parts: Parts, start: string): FileRow[] {
  const page = xml(parts, 'word/document.xml');
  if (!page) throw new UnreadableFile('Isi berkas Word ini tidak bisa dibaca.');
  const targets = links(parts, 'word/document.xml');
  const rows: FileRow[] = [];
  for (const table of kids(all(page, 'body')[0]).flatMap((n) => (n.localName === 'tbl' ? [n] : []))) {
    let cells = new Map<string, Filled>();
    const close = () => {
      if (cells.size > 1) rows.push({ at: `Soal ${rows.length + 1}`, cells });
      cells = new Map();
    };
    for (const row of kids(table, 'tr')) {
      const [name, value] = kids(row, 'tc');
      if (!value) continue;
      const label = key(wordCell(name, parts, targets).text);
      // Two tables without a line between them are joined by Word.
      if (label === start && cells.size) close();
      if (label) cells.set(label, wordCell(value, parts, targets));
    }
    close();
  }
  return rows;
}

const filled = (c: Filled | undefined) => !!c && !!(c.text || c.images.length || c.tables.length);
function headed(table: Array<Array<Filled | undefined> | undefined>, wanted: string): FileRow[] {
  // A title above the heading is allowed.
  const top = table.findIndex((r) => r?.some((c) => key(c?.text ?? '') === wanted));
  if (top < 0) throw new UnreadableFile('Judul kolomnya tidak sama dengan templat. Unduh templatnya, lalu salin soalnya ke sana.');
  const heads = Array.from(table[top]!, (c) => key(c?.text ?? ''));
  return table.slice(top + 1).flatMap((r, i) => (r?.some(filled) ? [{ at: `Baris ${top + i + 2}`, cells: new Map(heads.flatMap((h, x) => (h && filled(r[x]) ? [[h, r[x]!] as const] : []))) }] : []));
}
/** `first` is the name every question starts with, `asks` the one its text stands under. */
export async function readQuestionFile(file: File, first: string, asks = 'pertanyaan'): Promise<FileRow[]> {
  if (file.size > 40 * 1024 * 1024) throw new UnreadableFile('Berkasnya terlalu besar, paling besar 40 MB. Bagi jadi beberapa berkas.');
  const buffer = await file.arrayBuffer();
  let rows: FileRow[];
  if (/\.(csv|txt|tsv)$/i.test(file.name)) {
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      text = new TextDecoder('windows-1252').decode(buffer);
    }
    rows = headed(csvRows(text).map((r) => r.map((c) => ({ ...empty(), text: tidy(c) }))), key(asks));
  } else if (/\.xlsx$/i.test(file.name)) rows = headed(excelTable(await unzip(buffer)), key(asks));
  else if (/\.docx$/i.test(file.name)) rows = wordRows(await unzip(buffer), key(first));
  else throw new UnreadableFile('Pilih berkas .xlsx, .docx, atau .csv. Berkas .xls dan .doc perlu disimpan ulang dulu.');
  return rows.filter((r) => filled(r.cells.get(key(asks))));
}

/* ---- the Word template ---- */
const plainXml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const paragraph = (text: string, style = '') => `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr>${text ? `<w:r><w:rPr>${style}</w:rPr><w:t xml:space="preserve">${plainXml(text)}</w:t></w:r>` : ''}</w:p>`;
export function wordTemplate(title: string, help: string[], questions: Array<Array<[string, string]>>): Uint8Array {
  const line = (side: string) => `<w:${side} w:val="single" w:sz="4" w:color="B9AEDD"/>`;
  const table = (rows: Array<[string, string]>) =>
    `<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(line).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="2200"/><w:gridCol w:w="7400"/></w:tblGrid>${rows
      .map(([name, value]) => `<w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="2200" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="EFE9FC"/></w:tcPr>${paragraph(name, '<w:b/>')}</w:tc><w:tc><w:tcPr><w:tcW w:w="7400" w:type="dxa"/></w:tcPr>${paragraph(value)}</w:tc></w:tr>`)
      .join('')}</w:tbl>`;
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return zip(
    [
      ['[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`],
      ['_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
      ['word/document.xml', `${head}<w:document xmlns:w="${W}"><w:body>${paragraph(title, '<w:b/><w:sz w:val="36"/>')}${help.map((h) => paragraph(h)).join('')}${paragraph('')}${questions.map(table).join(paragraph(''))}${paragraph('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1100" w:right="1100" w:bottom="1100" w:left="1100" w:header="600" w:footer="600" w:gutter="0"/></w:sectPr></w:body></w:document>`],
    ],
    new Date(),
  );
}
