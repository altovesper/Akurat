import { describe, expect, it } from 'vitest';
import { crc32, fileName, printable, workbook } from '@/lib/sheet-file';

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('sheet files', () => {
  it('matches the published checksum example', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes a zip that opens with the five parts and escaped text', () => {
    const file = workbook('Hasil', [['Nama', 'Nilai'], ['Ani & <Budi>', 87.5], [null, undefined]]);
    expect(Array.from(file.slice(0, 4))).toEqual([0x50, 0x4b, 3, 4]);
    const body = text(file);
    expect(body).toContain('xl/worksheets/sheet1.xml');
    expect(body).toContain('Ani &amp; &lt;Budi&gt;');
    expect(body).toContain('87.5');
    expect(body).not.toContain('<Budi>');
  });

  it('keeps markup out of the printed page', () => {
    expect(printable('Hasil', 'Semua', [['Nama'], ['<img src=x onerror=alert(1)>']])).not.toContain('<img src=x');
  });

  it('names files without characters Windows refuses', () => {
    expect(fileName('Hasil AKURAT Exam', 'Kelas 10/11: "A"', null, '30 Des 2026')).not.toMatch(/[\\/:*?"<>|]/);
  });
});
