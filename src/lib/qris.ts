/** Reads and writes the text inside a QRIS code (EMVCo merchant QR): two-digit tag, two-digit length, value. */
type Field = [tag: string, value: string];

const METHOD = '01';
const AMOUNT = '54';
const CHECKSUM = '63';
/** Amount, and the tip fields that only make sense for the amount they came with. */
const REPLACED = new Set([AMOUNT, '55', '56', '57', CHECKSUM]);

export function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function readFields(payload: string): Field[] | null {
  const fields: Field[] = [];
  for (let at = 0; at < payload.length; ) {
    const tag = payload.slice(at, at + 2);
    const size = payload.slice(at + 2, at + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(size)) return null;
    const value = payload.slice(at + 4, at + 4 + Number(size));
    if (value.length !== Number(size)) return null;
    fields.push([tag, value]);
    at += 4 + value.length;
  }
  return fields;
}

/**
 * The merchant's own QRIS with the amount filled in, so the buyer types nothing.
 * Returns null when the source code is damaged or the amount makes no sense;
 * the caller then shows the plain code instead of a doubtful one.
 */
export function qrisWithAmount(payload: string, amount: number): string | null {
  const source = payload.trim();
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 10_000_000) return null;
  if (crc16(source.slice(0, -4)) !== source.slice(-4).toUpperCase()) return null;
  const fields = readFields(source);
  if (!fields || fields[0]?.[0] !== '00' || !fields.some(([tag]) => tag === '59')) return null;

  const next: Field[] = fields.filter(([tag]) => !REPLACED.has(tag) && tag !== METHOD);
  // 12 tells the paying app that this code is for one payment.
  next.splice(1, 0, [METHOD, '12']);
  const after = next.findIndex(([tag]) => tag > AMOUNT);
  next.splice(after < 0 ? next.length : after, 0, [AMOUNT, String(amount)]);

  const body = next.map(([tag, value]) => `${tag}${String(value.length).padStart(2, '0')}${value}`).join('') + `${CHECKSUM}04`;
  return body + crc16(body);
}
