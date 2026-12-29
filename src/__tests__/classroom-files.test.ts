import { describe, expect, it } from 'vitest';
import { fromMarkdown, questionExample, readMaterials, readQuestions } from '@/features/classroom/teacher/files';
import { withoutHeading } from '@/features/classroom/headings';
import { readExpression } from '@/features/classroom/board/chemistry';

describe('material files', () => {
  it('splits Markdown on its second-level headings', () => {
    const parts = fromMarkdown('## Mol\n\nJumlah zat.\n\n## Massa molar\n\n$$M = m / n$$');
    expect(parts.map((p) => p.title)).toEqual(['Mol', 'Massa molar']);
    expect(parts[0].blocks[0]).toMatchObject({ type: 'markdown', text: 'Jumlah zat.' });
  });
  it('turns the old youtube block into a video', () => {
    const [part] = fromMarkdown('## Video\n\n```youtube\nhttps://youtu.be/dQw4w9WgXcQ\n```');
    expect(part.blocks[0]).toMatchObject({ type: 'video', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
  });
  it('reads the older material format', () => {
    const [m] = readMaterials('x.json', JSON.stringify({ format: 'akurat-material-v1', title: 'Larutan', topic: 'Larutan', content: '## Satu\n\nIsi' }), [])!;
    expect(m.title).toBe('Larutan');
    expect(m.sections).toHaveLength(1);
  });
  it('refuses files that are something else', () => {
    expect(readMaterials('x.json', '{"nama":1}', [])).toBeNull();
    expect(readMaterials('x.json', 'bukan json', [])).toBeNull();
  });
});

describe('question files', () => {
  it('reads its own example', () => {
    expect(readQuestions(JSON.stringify(questionExample), [])).toHaveLength(questionExample.questions.length);
  });
  it('refuses broken files', () => {
    expect(readQuestions('[', [])).toBeNull();
  });
});

describe('graph text', () => {
  it('reads an equation without running it as code', () => {
    const line = readExpression('y = 2x + 1');
    expect(line?.at(3, 0)).toBe(7);
    expect(readExpression('y = alert(1)')).toBeNull();
  });
});

describe('older readings', () => {
  it('drops the heading that repeats the section name, and only that one', () => {
    expect(withoutHeading('## Rumus Dasar\n\n### Mol\nn = m / Mr', 'Rumus Dasar')).toBe('### Mol\nn = m / Mr');
    expect(withoutHeading('## Contoh\n\nIsi', 'Rumus Dasar')).toBe('## Contoh\n\nIsi');
    expect(withoutHeading('Isi tanpa judul', 'Isi tanpa judul')).toBe('Isi tanpa judul');
  });
});
