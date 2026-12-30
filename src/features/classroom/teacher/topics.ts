import type { Topic } from '../types';

/** A topic that exists, or one that is made while saving. */
export interface TopicChoice {
  id?: string;
  subject: string;
  module: string;
  name: string;
}
export const ownModule = 'Topik lain';
export const topicInput = (t: TopicChoice, extra: { code?: string } = {}) => (t.id ? { topicId: t.id } : { newTopic: { subject: t.subject, module: t.module || ownModule, name: t.name, ...extra } });

/** Suggestions per subject, so a teacher rarely has to type one. */
export const TOPICS: Record<string, Record<string, string[]>> = {
  Kimia: {
    'Dasar kimia': ['Stoikiometri', 'Atom', 'Sistem periodik', 'Ikatan kimia', 'Bentuk molekul', 'Tata nama senyawa'],
    Larutan: ['Larutan', 'Asam dan basa', 'Larutan penyangga', 'Hidrolisis garam', 'Titrasi', 'Koloid'],
    'Reaksi dan energi': ['Reaksi kimia', 'Energi reaksi', 'Laju reaksi', 'Kesetimbangan kimia', 'Redoks', 'Sel volta dan elektrolisis'],
    'Kimia organik': ['Hidrokarbon', 'Minyak bumi', 'Gugus fungsi', 'Polimer', 'Karbohidrat, protein, lemak'],
  },
  Fisika: {
    Gerak: ['Gerak dan gaya', 'Usaha dan energi', 'Momentum', 'Gerak melingkar', 'Gravitasi'],
    'Getaran dan cahaya': ['Getaran', 'Bunyi', 'Cahaya', 'Alat optik'],
    'Panas dan zat': ['Suhu dan kalor', 'Zat cair', 'Gas ideal', 'Termodinamika'],
    'Listrik dan fisika modern': ['Listrik', 'Magnet', 'Induksi listrik', 'Fisika atom', 'Radioaktivitas'],
  },
  Biologi: {
    'Sel dan gen': ['Sel', 'Energi', 'Pembelahan sel', 'Pewarisan sifat', 'DNA'],
    'Makhluk hidup': ['Virus dan bakteri', 'Jamur', 'Tumbuhan', 'Hewan', 'Evolusi'],
    'Tubuh dan lingkungan': ['Tubuh manusia', 'Pencernaan', 'Pernapasan', 'Sistem saraf', 'Ekosistem'],
  },
  Matematika: {
    Aljabar: ['Fungsi', 'Aljabar', 'Barisan', 'Logaritma', 'Pertidaksamaan'],
    Geometri: ['Trigonometri', 'Dimensi tiga', 'Lingkaran', 'Vektor', 'Transformasi'],
    'Kalkulus dan data': ['Limit', 'Turunan', 'Integral', 'Statistika', 'Peluang'],
  },
};
/** Topics in use first keep their own module; suggestions that are already in use are not repeated. */
export function topicShelf(topics: Topic[], subject: string): Array<[string, TopicChoice[]]> {
  const known = topics.filter((t) => t.subject === subject);
  const names = new Set(known.map((t) => t.name.toLowerCase()));
  const out = new Map<string, TopicChoice[]>();
  const put = (t: TopicChoice) => out.set(t.module, [...(out.get(t.module) ?? []), t]);
  known.forEach((t) => put({ id: t.id, subject, module: t.module, name: t.name }));
  Object.entries(TOPICS[subject] ?? {}).forEach(([module, list]) => list.filter((n) => !names.has(n.toLowerCase())).forEach((name) => put({ subject, module, name })));
  return Array.from(out);
}
