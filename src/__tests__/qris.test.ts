import { describe, expect, it } from 'vitest';
import qrcode from 'qrcode-generator';
import { crc16, qrisWithAmount, readFields } from '@/lib/qris';

const body = '00020101021126260014ID.CO.QRIS.WWW0204TEST5204899953033605802ID5908TOKO UJI6008SURABAYA6304';
const plain = body + crc16(body);

describe('qrisWithAmount', () => {
  it('knows the standard checksum', () => expect(crc16('123456789')).toBe('29B1'));
  it('fills the amount in, marks the code as single use and keeps everything else', () => {
    const made = qrisWithAmount(plain, 175043) as string;
    const [was, now] = [new Map(readFields(plain)), new Map(readFields(made))];
    expect(now.get('54')).toBe('175043');
    expect(now.get('01')).toBe('12');
    expect(made.slice(-4)).toBe(crc16(made.slice(0, -4)));
    for (const [tag, value] of was) if (!['01', '63'].includes(tag)) expect(now.get(tag)).toBe(value);
    expect(Array.from(now.keys())).toEqual(Array.from(now.keys()).sort());
    expect(new Map(readFields(qrisWithAmount(made, 25001) as string)).get('54')).toBe('25001');
  });
  it('refuses a damaged code and amounts that make no sense', () => {
    expect(qrisWithAmount(plain.replace('TOKO', 'TOKA'), 1000)).toBeNull();
    expect(qrisWithAmount('', 1000)).toBeNull();
    for (const n of [0, -1, 1.5, NaN, 99_999_999]) expect(qrisWithAmount(plain, n)).toBeNull();
  });
  it('fits in a code', () => {
    const code = qrcode(0, 'M');
    code.addData(qrisWithAmount(plain, 175043) as string, 'Byte');
    expect(() => code.make()).not.toThrow();
  });
});
