// node db/lessons/build.mjs: checks the readings and writes db/005_lessons.sql and db/006_more_lessons.sql
import fs from 'fs';
import { LESSONS } from './content.mjs';
import { MODULES, MORE } from './more.mjs';

const here = new URL('.', import.meta.url);
const bad = [];
for (const l of [...LESSONS, ...MORE])
  for (const s of l.sections)
    for (const b of s.blocks) {
      const at = `${l.title} / ${s.title}`;
      if (b.type === 'question' && (b.options.length !== 4 || new Set(b.options).size !== 4 || !b.options[b.answer] || !b.explanation)) bad.push(`${at}: ${b.stem}`);
      if (b.type === 'image' && !fs.existsSync(new URL(`../../public${b.url}`, here))) bad.push(`${at}: ${b.url}`);
      if (b.type === 'table' && new Set(b.rows.map((r) => r.length)).size !== 1) bad.push(`${at}: table`);
    }
if (bad.length) throw new Error(bad.join('\n'));
const dressed = (lessons) => JSON.stringify(lessons.map(({ cover, color, ...l }) => ({ ...l, cover: { board: { kind: 'photo', url: `/covers/${cover}.webp` }, color } })));
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
fs.writeFileSync(
  new URL('../005_lessons.sql', here),
  `-- The five official chemistry readings, rewritten. Made by db/lessons/build.mjs, do not edit by hand.
-- Run once. Readings keep their id, and so do their first sections: progress and shared links stay valid.
-- The earlier text stays in \`documents\`.
DO $run$
DECLARE l jsonb; s jsonb; m uuid; n int; old uuid;
BEGIN
  FOR l IN SELECT * FROM jsonb_array_elements($json$${dressed(LESSONS)}$json$::jsonb) LOOP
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
fs.writeFileSync(
  new URL('../006_more_lessons.sql', here),
  `-- Seven more chemistry readings with their topics. Made by db/lessons/build.mjs, do not edit by hand.
-- Safe to run again: a reading, topic or module that already exists is left as it is.
DO $run$
DECLARE l jsonb; s jsonb; k record; subj uuid; author uuid; mo uuid; t uuid; m uuid; n int; place int;
BEGIN
  SELECT x.created_by, mo2.subject_id, x.position INTO author, subj, place
    FROM materials x JOIN users u ON u.id = x.created_by JOIN topics t2 ON t2.id = x.topic_id JOIN modules mo2 ON mo2.id = t2.module_id
    WHERE u.role = 'admin' AND x.archived_at IS NULL AND x.status = 'published' ORDER BY x.position DESC LIMIT 1;
  IF author IS NULL THEN RAISE EXCEPTION 'run 005_lessons.sql first'; END IF;
  FOR k IN SELECT * FROM jsonb_each_text('${JSON.stringify(Object.fromEntries(Object.values(MODULES).map((name) => [slug(name), name])))}'::jsonb) LOOP
    IF NOT EXISTS (SELECT 1 FROM modules WHERE subject_id = subj AND slug = k.key) THEN
      INSERT INTO modules (subject_id, name, slug, position) VALUES (subj, k.value, k.key, (SELECT max(position) + 1 FROM modules WHERE subject_id = subj));
    END IF;
  END LOOP;
  FOR l IN SELECT * FROM jsonb_array_elements($json$${dressed(MORE.map((l) => ({ ...l, module: slug(MODULES[l.module]), slug: slug(l.topic) })))}$json$::jsonb) LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM materials x JOIN users u ON u.id = x.created_by WHERE x.title = l->>'title' AND u.role = 'admin');
    SELECT id INTO mo FROM modules WHERE subject_id = subj AND slug = l->>'module';
    SELECT id INTO t FROM topics WHERE module_id = mo AND slug = l->>'slug' AND archived_at IS NULL;
    IF t IS NULL THEN
      INSERT INTO topics (module_id, name, slug, position) VALUES (mo, l->>'topic', l->>'slug', (SELECT coalesce(max(position), 0) + 1 FROM topics WHERE module_id = mo)) RETURNING id INTO t;
    END IF;
    place := place + 1;
    INSERT INTO materials (topic_id, created_by, title, summary, cover, minutes, objectives, position, status)
      VALUES (t, author, l->>'title', l->>'summary', l->'cover', (l->>'minutes')::int, l->'objectives', place, 'published') RETURNING id INTO m;
    n := 0;
    FOR s IN SELECT * FROM jsonb_array_elements(l->'sections') LOOP
      n := n + 1;
      INSERT INTO material_sections (material_id, position, title, blocks) VALUES (m, n, s->>'title', s->'blocks');
    END LOOP;
  END LOOP;
END $run$;
`,
);
console.log([...LESSONS, ...MORE].map((l) => `${l.title}: ${l.sections.length} bagian, ${l.sections.flatMap((s) => s.blocks).length} blok`).join('\n'));
