import { describe, expect, it } from 'vitest';
import { atomOfName, firstName, letters } from '@/lib/name-atom';

describe('atom of a name', () => {
  it('uses the number of letters as the atomic number', () => {
    expect(atomOfName('Laras')).toMatchObject({ sym: 'B', p: 5, n: 6, shells: [2, 3] });
    expect(atomOfName("Nur'aini")).toMatchObject({ sym: 'N', p: 7 });
  });
  it('stops at calcium and ignores names without letters', () => {
    expect(atomOfName('A'.repeat(40))).toMatchObject({ sym: 'Ca', shells: [2, 8, 8, 2] });
    expect(atomOfName(' 12 ')).toBeNull();
  });
  it('counts as many electrons as protons for every element', () => {
    for (let i = 1; i <= 20; i++) {
      const el = atomOfName('a'.repeat(i));
      expect(el?.shells.reduce((a, b) => a + b, 0)).toBe(i);
    }
  });
  it('takes the first word and strips headline marks', () => {
    expect(firstName('  *laras* kinanti')).toBe('Laras');
    expect(letters('Siti-Aminah')).toBe(10);
  });
});
