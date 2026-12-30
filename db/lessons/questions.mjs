// node db/lessons/questions.mjs: questions for the seven newer topics, writes ../007_more_questions.sql
// [level 1 to 7, stem, right answer, four wrong ones, explanation]
import fs from 'fs';

export const QUESTIONS = {
  'struktur-atom': [
    [1, 'Partikel mana yang menentukan jenis unsur sebuah atom?', 'Proton', ['Neutron', 'Elektron', 'Nukleon', 'Elektron valensi'], 'Jumlah proton sama dengan nomor atom, dan nomor atom hanya dimiliki satu unsur.'],
    [2, 'Atom aluminium punya nomor atom 13 dan nomor massa 27. Berapa jumlah neutronnya?', '14', ['13', '27', '40', '10'], 'Neutron = 27 − 13 = 14.'],
    [2, 'Bagaimana konfigurasi elektron per kulit untuk fosfor (Z = 15)?', '2, 8, 5', ['2, 5, 8', '8, 5, 2', '2, 10, 3', '5, 8, 2'], 'Kulit pertama 2, kulit kedua 8, sisanya 5 di kulit ketiga.'],
    [3, 'Ion Ca²⁺ berasal dari atom dengan nomor atom 20. Berapa jumlah elektronnya?', '18', ['20', '22', '2', '40'], 'Muatan 2+ berarti dua elektron lepas: 20 − 2 = 18.'],
    [4, 'Pasangan mana yang merupakan isotop?', '¹²C dan ¹⁴C', ['¹⁴C dan ¹⁴N', '¹⁶O dan ¹⁶N', 'O₂ dan O₃', '⁴⁰Ar dan ⁴⁰Ca'], 'Isotop punya jumlah proton yang sama tetapi jumlah neutron yang berbeda.'],
    [5, 'Bagaimana konfigurasi elektron ion Fe³⁺? (Z = 26)', '[Ar] 3d⁵', ['[Ar] 4s² 3d³', '[Ar] 4s² 3d⁶', '[Ar] 3d⁶', '[Ar] 4s¹ 3d⁴'], 'Dua elektron 4s lepas lebih dulu, lalu satu dari 3d. Dari 3d⁶ tersisa 3d⁵.'],
    [6, 'Klorin di alam terdiri dari 75% ³⁵Cl dan 25% ³⁷Cl. Berapa massa atom relatifnya?', '35,5', ['36,0', '35,0', '36,5', '35,25'], '(0,75 × 35) + (0,25 × 37) = 26,25 + 9,25 = 35,5.'],
    [6, 'Berapa elektron tidak berpasangan pada atom nitrogen (Z = 7)?', '3', ['1', '2', '5', '0'], 'Konfigurasinya 1s² 2s² 2p³. Ketiga elektron 2p menempati orbital yang berbeda.'],
  ],
  'sistem-periodik': [
    [1, 'Unsur dengan konfigurasi elektron 2, 8, 1 terletak di golongan apa?', 'IA', ['IIA', 'IIIA', 'VIIA', 'VIIIA'], 'Elektron valensinya satu, jadi golongan IA.'],
    [2, 'Unsur dengan nomor atom 16 terletak di mana?', 'Periode 3, golongan VIA', ['Periode 2, golongan VIA', 'Periode 3, golongan IVA', 'Periode 6, golongan IIIA', 'Periode 4, golongan VIA'], 'Konfigurasinya 2, 8, 6: tiga kulit dan enam elektron valensi.'],
    [3, 'Bagaimana urutan jari-jari atom dari yang terkecil untuk Na, Mg, dan Al?', 'Al, Mg, Na', ['Na, Mg, Al', 'Mg, Al, Na', 'Al, Na, Mg', 'Na, Al, Mg'], 'Dalam satu periode, jari-jari mengecil ke kanan karena tarikan inti makin kuat.'],
    [3, 'Mengapa gas mulia sulit bereaksi?', 'Kulit terluarnya sudah penuh', ['Massanya ringan', 'Intinya tidak bermuatan', 'Tidak punya elektron', 'Selalu berwujud gas'], 'Kulit terluar yang penuh membuat atomnya stabil tanpa perlu memberi atau menerima elektron.'],
    [4, 'Mengapa energi ionisasi pertama kalium lebih kecil daripada natrium?', 'Elektron terluar K lebih jauh dari inti', ['Proton K lebih sedikit', 'K punya elektron valensi lebih banyak', 'K tidak bermuatan', 'Jari-jari K lebih kecil'], 'K punya satu kulit lebih banyak, jadi elektron terluarnya lebih mudah lepas.'],
    [5, 'Mana urutan keelektronegatifan yang naik?', 'Na, Al, S, Cl', ['Cl, S, Al, Na', 'Na, S, Al, Cl', 'Al, Na, Cl, S', 'S, Cl, Na, Al'], 'Keempatnya di periode 3. Dari kiri ke kanan keelektronegatifannya naik.'],
    [6, 'Unsur X punya energi ionisasi berturut-turut 578, 1.817, 2.745, dan 11.577 kJ/mol. Di golongan mana X?', 'IIIA', ['IA', 'IIA', 'IVA', 'VA'], 'Lonjakan besar terjadi setelah elektron ketiga, jadi elektron valensinya tiga.'],
    [6, 'Mengapa jari-jari Na⁺ lebih kecil daripada atom Na?', 'Satu kulit elektronnya hilang', ['Protonnya bertambah', 'Neutronnya berkurang', 'Kulitnya bertambah', 'Massanya berkurang banyak'], 'Na (2, 8, 1) menjadi Na⁺ (2, 8), jadi kulit ketiganya tidak ada lagi.'],
  ],
  'ikatan-kimia': [
    [1, 'Senyawa mana yang memiliki ikatan ion?', 'MgO', ['CO₂', 'NH₃', 'CH₄', 'HCl'], 'Mg adalah logam dan O nonlogam, jadi elektronnya berpindah.'],
    [2, 'Apa rumus senyawa yang terbentuk dari Al³⁺ dan SO₄²⁻?', 'Al₂(SO₄)₃', ['AlSO₄', 'Al₃(SO₄)₂', 'Al(SO₄)₃', 'Al₂SO₄'], 'Dua Al³⁺ membawa +6 dan tiga SO₄²⁻ membawa −6, jadi totalnya nol.'],
    [3, 'Berapa pasangan elektron ikatan di dalam molekul N₂?', '3', ['1', '2', '5', '6'], 'Setiap N butuh tiga elektron lagi, jadi keduanya berbagi tiga pasang.'],
    [3, 'Mengapa lelehan NaCl dapat menghantarkan listrik?', 'Ion-ionnya bebas bergerak', ['Elektronnya bebas bergerak', 'Molekulnya polar', 'Atomnya netral', 'Ikatannya kovalen'], 'Saat meleleh, Na⁺ dan Cl⁻ tidak lagi terkunci di kristal.'],
    [4, 'Bagaimana bentuk molekul NH₃?', 'Piramida segitiga', ['Segitiga datar', 'Tetrahedral', 'Bengkok', 'Linear'], 'Ada tiga ikatan dan satu pasangan elektron bebas di atom N.'],
    [5, 'Molekul mana yang ikatannya polar tetapi molekulnya nonpolar?', 'CO₂', ['H₂O', 'HCl', 'NH₃', 'Cl₂'], 'Dua ikatan C=O sama kuat dan berlawanan arah, jadi saling meniadakan.'],
    [6, 'Mengapa titik didih H₂O jauh lebih tinggi daripada H₂S?', 'Ada ikatan hidrogen antarmolekul air', ['Massa H₂O lebih besar', 'Ikatan O−H mudah putus', 'H₂S molekulnya ion', 'Air tidak punya pasangan elektron bebas'], 'O sangat elektronegatif, sehingga H di satu molekul air tertarik ke O di molekul lain.'],
    [7, 'Atom pusat sebuah molekul memiliki 5 pasangan elektron, dua di antaranya bebas. Apa bentuk molekulnya?', 'Huruf T', ['Bipiramida segitiga', 'Jungkat-jungkit', 'Linear', 'Segitiga datar'], 'Tipe AX₃E₂, seperti ClF₃. Kedua pasangan bebas berada di bidang ekuatorial.'],
  ],
  termokimia: [
    [1, 'Peristiwa mana yang termasuk reaksi eksoterm?', 'Pembakaran gas elpiji', ['Fotosintesis', 'Penguraian batu kapur', 'Es mencair', 'Pelarutan amonium nitrat'], 'Pembakaran melepas kalor ke lingkungan.'],
    [2, 'Berapa kalor untuk menaikkan suhu 100 g air dari 20 °C ke 40 °C? (c = 4,2 J/g°C)', '8,4 kJ', ['4,2 kJ', '16,8 kJ', '84 kJ', '0,84 kJ'], '100 × 4,2 × 20 = 8.400 J = 8,4 kJ.'],
    [3, 'Reaksi A → B punya ΔH = +120 kJ. Berapa ΔH untuk B → A?', '−120 kJ', ['+120 kJ', '−240 kJ', '+60 kJ', '0 kJ'], 'Membalik reaksi berarti membalik tanda ΔH-nya.'],
    [3, 'Pembakaran 1 mol C₂H₅OH melepas 1.368 kJ. Berapa kalor dari 23 g etanol? (Mr = 46)', '684 kJ', ['1.368 kJ', '2.736 kJ', '342 kJ', '456 kJ'], '23 : 46 = 0,5 mol. Kalornya 0,5 × 1.368 = 684 kJ.'],
    [4, 'Diketahui ΔHf° SO₂ = −297 kJ/mol dan SO₃ = −396 kJ/mol. Berapa ΔH untuk 2SO₂ + O₂ → 2SO₃?', '−198 kJ', ['−99 kJ', '+198 kJ', '−693 kJ', '−1.386 kJ'], '2 × (−396) − 2 × (−297) = −792 + 594 = −198 kJ.'],
    [5, 'N₂ + 3H₂ → 2NH₃. Energi ikatan N≡N 946, H−H 436, N−H 391 kJ/mol. Berapa ΔH-nya?', '−92 kJ', ['+92 kJ', '−46 kJ', '−964 kJ', '+218 kJ'], 'Diputus: 946 + 3 × 436 = 2.254. Dibentuk: 6 × 391 = 2.346. Selisihnya −92 kJ.'],
    [6, '4 g NaOH (Mr 40) dilarutkan dalam air hingga massa larutan 100 g. Suhunya naik 10,5 °C. Berapa ΔH pelarutannya? (c = 4,2 J/g°C)', '−44,1 kJ/mol', ['−4,41 kJ/mol', '+44,1 kJ/mol', '−441 kJ/mol', '−11,0 kJ/mol'], 'q = 100 × 4,2 × 10,5 = 4,41 kJ untuk 0,1 mol, jadi 44,1 kJ per mol dan dilepas.'],
    [7, 'Mengapa ΔH dari energi ikatan rata-rata sering sedikit berbeda dari hasil percobaan?', 'Energi ikatan rata-rata diambil dari banyak senyawa', ['Hukum Hess tidak berlaku untuk gas', 'Percobaan selalu salah', 'Energi ikatan berubah tiap detik', 'Reaksi eksoterm tidak punya energi ikatan'], 'Kekuatan ikatan yang sama sedikit berbeda di tiap molekul, sedangkan tabel memakai rata-ratanya.'],
  ],
  'asam-basa': [
    [1, 'Zat mana yang mengubah lakmus merah menjadi biru?', 'Air sabun', ['Air jeruk', 'Cuka', 'Air murni', 'Air garam'], 'Lakmus merah menjadi biru di dalam basa.'],
    [2, 'Berapa pH larutan HNO₃ 0,01 M?', '2', ['1', '12', '0,01', '10'], '[H⁺] = 10⁻² M, jadi pH = 2.'],
    [3, 'Berapa pH larutan NaOH 0,1 M?', '13', ['1', '12', '10', '7'], 'pOH = 1, jadi pH = 14 − 1 = 13.'],
    [3, 'Apa basa konjugasi dari H₂PO₄⁻?', 'HPO₄²⁻', ['H₃PO₄', 'PO₄³⁻', 'OH⁻', 'H₂O'], 'Basa konjugasi terbentuk setelah asam melepas satu H⁺.'],
    [4, 'Berapa pH larutan H₂SO₄ 0,005 M?', '2', ['3', '2,3', '1', '5'], 'Setiap H₂SO₄ melepas 2 H⁺: [H⁺] = 0,01 M, jadi pH = 2.'],
    [5, 'Suatu asam lemah HA 0,1 M punya pH 3. Berapa nilai Ka-nya?', '10⁻⁵', ['10⁻³', '10⁻⁴', '10⁻⁶', '10⁻²'], 'Ka = [H⁺]² : M = 10⁻⁶ : 10⁻¹ = 10⁻⁵.'],
    [6, '100 mL HCl 0,1 M dicampur 100 mL NaOH 0,3 M. Berapa pH campurannya?', '13', ['12', '1', '7', '11'], 'Sisa OH⁻ = 30 − 10 = 20 mmol di dalam 200 mL, yaitu 0,1 M. pOH 1, jadi pH 13.'],
    [7, 'Larutan CH₃COOH dan HCl sama-sama ber-pH 3. Mana pernyataan yang benar?', 'Konsentrasi CH₃COOH lebih besar', ['Konsentrasi keduanya sama', 'Konsentrasi HCl lebih besar', 'CH₃COOH terurai seluruhnya', 'Volume NaOH untuk menetralkannya sama'], 'Asam lemah hanya terurai sebagian, jadi butuh lebih banyak zat untuk menghasilkan H⁺ yang sama.'],
  ],
  'redoks-dan-elektrokimia': [
    [1, 'Apa yang terjadi pada zat yang mengalami oksidasi?', 'Melepas elektron', ['Menerima elektron', 'Biloksnya turun', 'Menerima proton', 'Tidak berubah'], 'Oksidasi berarti melepas elektron, sehingga biloksnya naik.'],
    [2, 'Berapa bilangan oksidasi S di dalam H₂SO₄?', '+6', ['+4', '−2', '+2', '+8'], '2(+1) + S + 4(−2) = 0, jadi S = +6.'],
    [3, 'Pada reaksi Mg + 2HCl → MgCl₂ + H₂, zat apa yang menjadi oksidator?', 'HCl', ['Mg', 'MgCl₂', 'H₂', 'Cl₂'], 'H di dalam HCl turun dari +1 menjadi 0. Ia menerima elektron.'],
    [4, 'Diketahui E° Ag⁺/Ag = +0,80 V dan E° Fe²⁺/Fe = −0,44 V. Berapa E° selnya?', '+1,24 V', ['+0,36 V', '−1,24 V', '−0,36 V', '+0,80 V'], 'Ag menjadi katoda: 0,80 − (−0,44) = 1,24 V.'],
    [5, 'Berapa gram perak yang mengendap jika arus 2 A dialirkan selama 965 detik ke larutan AgNO₃? (Ar Ag = 108)', '2,16 g', ['1,08 g', '4,32 g', '0,54 g', '10,8 g'], '2 × 965 = 1.930 C, yaitu 0,02 mol elektron. Massanya 0,02 × 108 = 2,16 g.'],
    [5, 'Gas apa yang terbentuk di anoda pada elektrolisis larutan NaCl pekat dengan elektrode karbon?', 'Cl₂', ['H₂', 'O₂', 'HCl', 'Na'], 'Di larutan pekat, ion Cl⁻ teroksidasi menjadi gas klorin.'],
    [6, 'Berapa koefisien H⁺ setelah reaksi ini setara: MnO₄⁻ + Fe²⁺ + H⁺ → Mn²⁺ + Fe³⁺ + H₂O?', '8', ['4', '5', '10', '16'], 'MnO₄⁻ + 5Fe²⁺ + 8H⁺ → Mn²⁺ + 5Fe³⁺ + 4H₂O.'],
    [7, 'Logam mana yang paling tepat untuk melindungi tangki besi dengan cara dikorbankan? E°: Fe −0,44; Sn −0,14; Cu +0,34; Mg −2,37; Ag +0,80 V.', 'Mg', ['Sn', 'Cu', 'Ag', 'Semuanya sama baik'], 'Logam pelindung harus lebih mudah teroksidasi daripada besi, jadi E°-nya lebih negatif.'],
  ],
  hidrokarbon: [
    [1, 'Apa rumus molekul propana?', 'C₃H₈', ['C₃H₆', 'C₃H₄', 'C₂H₆', 'C₄H₁₀'], 'Alkana punya rumus CₙH₂ₙ₊₂. Untuk n = 3, hidrogennya 8.'],
    [2, 'Senyawa C₄H₆ dengan rantai terbuka dan satu ikatan rangkap tiga termasuk golongan apa?', 'Alkuna', ['Alkana', 'Alkena', 'Alkohol', 'Sikloalkana'], 'Rumusnya sesuai CₙH₂ₙ₋₂.'],
    [3, 'Apa nama senyawa CH₃−CH(CH₃)−CH₃?', '2-metilpropana', ['Butana', '1-metilpropana', '2-metilbutana', 'Pentana'], 'Rantai utamanya 3 karbon dengan cabang metil di nomor 2.'],
    [3, 'Reaksi apa yang terjadi saat C₂H₄ + Br₂ → C₂H₄Br₂?', 'Adisi', ['Substitusi', 'Eliminasi', 'Pembakaran', 'Polimerisasi'], 'Ikatan rangkapnya terbuka dan dua atom Br masuk.'],
    [4, 'Berapa atom karbon sekunder di dalam n-pentana?', '3', ['1', '2', '4', '5'], 'Karbon nomor 2, 3, dan 4 masing-masing terikat ke dua karbon lain.'],
    [4, 'Mana yang memiliki titik didih paling tinggi?', 'n-heksana', ['n-butana', 'n-pentana', '2-metilbutana', '2,2-dimetilpropana'], 'Rantainya paling panjang, jadi gaya tarik antarmolekulnya paling kuat.'],
    [5, 'Berapa liter O₂ (STP) yang dibutuhkan untuk membakar sempurna 11 g C₃H₈? (Mr = 44)', '28 L', ['5,6 L', '22,4 L', '112 L', '14 L'], 'C₃H₈ + 5O₂ → 3CO₂ + 4H₂O. 0,25 mol propana butuh 1,25 mol O₂, yaitu 28 L.'],
    [6, 'Berapa isomer struktur yang dimiliki C₆H₁₄?', '5', ['3', '4', '6', '7'], 'n-heksana, 2-metilpentana, 3-metilpentana, 2,2-dimetilbutana, dan 2,3-dimetilbutana.'],
  ],
};

const rows = [];
let n = 0;
for (const [topic, list] of Object.entries(QUESTIONS))
  for (const [level, stem, right, wrong, why] of list) {
    n++;
    const all = [right, ...wrong];
    if (new Set(all).size !== 5) throw new Error(stem);
    // The right answer sits at a fixed but uneven place.
    const at = (n * 7 + level * 3) % 5;
    const texts = [...wrong.slice(0, at), right, ...wrong.slice(at)];
    rows.push({ topic, level, stem, options: texts.map((text, i) => ({ key: 'ABCDE'[i], text })), answer: ['ABCDE'[at]], why, seconds: 25 + level * 12, legacy: `official/${topic}/${list.findIndex((x) => x[1] === stem) + 1}` });
  }
fs.writeFileSync(
  new URL('../007_more_questions.sql', import.meta.url),
  `-- ${rows.length} official questions for the topics added by 006. Made by db/lessons/questions.mjs, do not edit by hand.
-- Safe to run again: a question that already exists is left as it is.
WITH d AS (SELECT * FROM jsonb_to_recordset($json$${JSON.stringify(rows)}$json$::jsonb) AS x(topic text, level int, stem text, options jsonb, answer jsonb, why text, seconds int, legacy text)),
author AS (SELECT x.created_by AS id FROM materials x JOIN users u ON u.id = x.created_by WHERE u.role = 'admin' AND x.archived_at IS NULL ORDER BY x.position LIMIT 1),
made AS (
  INSERT INTO questions (topic_id, scope, used_for, created_by, kind, level, stem, options, seconds, legacy_id)
  SELECT t.id, 'global', 'both', author.id, 'single', d.level, d.stem, d.options, d.seconds, d.legacy
  FROM d CROSS JOIN author JOIN topics t ON t.slug = d.topic AND t.archived_at IS NULL AND t.is_shared
  ON CONFLICT (legacy_id) DO NOTHING RETURNING id, legacy_id)
INSERT INTO question_answers (question_id, answer, explanation) SELECT made.id, d.answer, d.why FROM made JOIN d ON d.legacy = made.legacy_id;
`,
);
console.log(Object.entries(QUESTIONS).map(([k, l]) => `${k}: ${l.length}`).join('\n'));
