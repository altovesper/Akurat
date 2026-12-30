// node db/lessons/build.mjs: checks the readings and writes db/005_lessons.sql
import fs from 'fs';
import { LESSONS } from './content.mjs';

const here = new URL('.', import.meta.url);
const bad = [];
for (const l of LESSONS)
  for (const s of l.sections)
    for (const b of s.blocks) {
      const at = `${l.title} / ${s.title}`;
      if (b.type === 'question' && (b.options.length !== 4 || new Set(b.options).size !== 4 || !b.options[b.answer] || !b.explanation)) bad.push(`${at}: ${b.stem}`);
      if (b.type === 'image' && !fs.existsSync(new URL(`../../public${b.url}`, here))) bad.push(`${at}: ${b.url}`);
      if (b.type === 'table' && new Set(b.rows.map((r) => r.length)).size !== 1) bad.push(`${at}: table`);
    }
if (bad.length) throw new Error(bad.join('\n'));
const data = LESSONS.map(({ cover, color, ...l }) => ({ ...l, cover: { board: { kind: 'photo', url: `/covers/${cover}.webp` }, color } }));
fs.writeFileSync(
  new URL('../005_lessons.sql', here),
  `-- The five official chemistry readings, rewritten. Made by db/lessons/build.mjs, do not edit by hand.
-- Run once. Readings keep their id, and so do their first sections: progress and shared links stay valid.
-- The earlier text stays in \`documents\`.
DO $run$
DECLARE l jsonb; s jsonb; m uuid; n int; old uuid;
BEGIN
  FOR l IN SELECT * FROM jsonb_array_elements($json$${JSON.stringify(data)}$json$::jsonb) LOOP
    SELECT x.id INTO m FROM materials x JOIN users u ON u.id = x.created_by WHERE x.title = l->>'title' AND u.role = 'admin' AND x.archived_at IS NULL ORDER BY x.created_at LIMIT 1;
    IF m IS NULL THEN RAISE NOTICE 'not found: %', l->>'title'; CONTINUE; END IF;
    UPDATE materials SET summary = l->>'summary', cover = l->'cover', minutes = (l->>'minutes')::int, objectives = l->'objectives', updated_at = now() WHERE id = m;
    n := 0;
    FOR s IN SELECT * FROM jsonb_array_elements(l->'sections') LOOP
      n := n + 1;
      SELECT id INTO old FROM material_sections WHERE material_id = m AND position = n;
      IF old IS NULL THEN INSERT INTO material_sections (material_id, position, title, blocks) VALUES (m, n, s->>'title', s->'blocks');
      ELSE UPDATE material_sections SET title = s->>'title', blocks = s->'blocks' WHERE id = old; END IF;
    END LOOP;
    DELETE FROM material_sections WHERE material_id = m AND position > n;
  END LOOP;
END $run$;
`,
);
console.log(LESSONS.map((l) => `${l.title}: ${l.sections.length} bagian, ${l.sections.flatMap((s) => s.blocks).length} blok`).join('\n'));
