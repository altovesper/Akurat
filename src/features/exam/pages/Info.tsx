'use client';

import Link from 'next/link';
import { CSSProperties, FC, useEffect, useState } from 'react';
import { Page } from '@/features/classroom/shell/Page';
import { Mark, Section } from '@/features/classroom/ui/kit';
import { DOMAINS, DOMAIN_ABOUT, DOMAIN_NAME, GRADES, PASS, PATH, type Domain, type PathNode } from '@/lib/exam-path';
import { MAX_TAB_VIOLATIONS } from '@/lib/msat-session';
import { COLOR, Road, RoadKey, gradeOf, nextNode, passed, roadWords, total, type Leg } from '../Road';
import { Grades } from './Result';

/** Twelve questions, spread over the three domains the way a real participant tends to miss them. */
const spread = (n: number): Record<Domain, number> => {
  const right = { knowing: 0, applying: 0, reasoning: 0 };
  const order: Domain[] = ['knowing', 'applying', 'knowing', 'reasoning', 'applying', 'knowing', 'applying', 'reasoning', 'knowing', 'applying', 'reasoning', 'reasoning'];
  order.slice(0, n).forEach((d) => right[d]++);
  return right;
};
const walk = (marks: number[]): Leg[] => {
  const legs: Leg[] = [];
  let node: PathNode | null = 'stage1_medium';
  for (const m of marks) {
    if (!node) break;
    const leg: Leg = { node, right: spread(m) };
    legs.push(leg);
    node = nextNode(leg);
  }
  return legs;
};

/** People move three sliders and watch where the exam would take them. */
const TryRoad: FC = () => {
  const [marks, setMarks] = useState([9, 7, 8]);
  const legs = walk(marks);
  const grade = gradeOf(legs);
  return (
    <div className="e-try">
      <div className="ctl">
        {marks.map((m, i) => (
          <div key={i}>
            <label htmlFor={`benar-${i}`}>
              Tahap {i + 1}, soal {PATH[legs[i].node].name.toLowerCase()}
            </label>
            <input id={`benar-${i}`} type="range" min={0} max={12} value={m} onChange={(e) => setMarks(marks.map((x, j) => (j === i ? Number(e.target.value) : x)))} />
            <output htmlFor={`benar-${i}`}>
              <b>{m} benar</b> {passed(legs[i]) ? (i < 2 ? 'soal berikutnya lebih sulit' : 'lulus') : i < 2 ? 'soal berikutnya lebih mudah' : 'belum lulus'}
            </output>
          </div>
        ))}
        <p role="status">
          Predikatnya <b>{grade}</b>, dengan {legs.reduce((n, l) => n + total(l), 0)} dari 36 soal benar.
        </p>
      </div>
      <Road legs={legs} label={roadWords(legs)} />
      <RoadKey />
    </div>
  );
};

const DOMAIN_WORDS: Record<Domain, { what: string; example: string }> = {
  knowing: { what: 'Mengukur kemampuan mengingat, memahami, dan menjelaskan prinsip-prinsip dasar kimia.', example: 'Jelaskan mengapa air memiliki titik didih lebih tinggi dari hidrogen sulfida berdasarkan ikatan hidrogen.' },
  applying: { what: 'Mengukur kemampuan mengaplikasikan rumus dan hukum kimia pada berbagai variasi soal, termasuk perhitungan dan masalah prosedural.', example: 'Hitung volume gas O₂ yang diperlukan untuk membakar 16 gram metana (CH₄) pada STP.' },
  reasoning: { what: 'Mengukur kemampuan menganalisis masalah kompleks, mengintegrasikan multi-konsep, dan memecahkan soal kontekstual non-rutin.', example: 'Dari data eksperimen berikut, tentukan orde reaksi dan tetapan laju reaksinya.' },
};
const DAY: Array<[string, string]> = [
  ['Masukkan kode', 'Kamu melihat aturan dan token yang terpakai sebelum benar-benar masuk.'],
  ['Ruang tunggu', 'Di sebagian ujian, pengawas memulai semua peserta bersama-sama.'],
  ['Tahap 1', '12 soal tingkat medium, sama untuk semua peserta.'],
  ['Istirahat', 'Biasanya 10 menit. Tahap berikutnya terbuka sendiri.'],
  ['Tahap 2 dan 3', 'Masing-masing 12 soal, mengikuti hasil tahap sebelumnya.'],
  ['Hasil', 'Tampil setelah ditinjau dan dibuka penyelenggara. Kamu dikabari.'],
];
const TIPS: Array<[string, string]> = [
  ['Isi semua soal', 'Jawaban salah tidak mengurangi nilai. Soal kosong dihitung belum benar.'],
  ['Jangan terpaku di satu soal', 'Lanjut dulu, lalu kembali lewat nomornya. Kamu bisa bebas berpindah soal dalam satu tahap.'],
  ['Soal terasa makin sulit itu bagus', 'Artinya kamu lulus tahap sebelumnya. Soal sulit dipakai untuk mencari batas kemampuanmu.'],
  ['Tutup aplikasi lain dulu', `Pindah tab dicatat, dan lebih dari ${MAX_TAB_VIOLATIONS} kali menghentikan ujian. Matikan juga pemberitahuan yang bisa menutup layar.`],
  ['Siapkan kertas coret-coretan', 'Kalkulator saintifik dan tabel periodik sudah ada di layar ujian.'],
  ['Pakai istirahatnya', 'Berdiri dan minum, tetapi kembali sebelum hitungannya habis. Waktu tahap berikutnya langsung berjalan.'],
];
const ASKED: Array<[string, string]> = [
  ['Berapa lama ujiannya?', 'Waktunya dihitung per tahap dan ditentukan penyelenggara, umumnya 20 sampai 40 menit. Lama pastinya tertulis sebelum kamu masuk.'],
  ['Apakah ujian bisa dijeda?', 'Tidak. Waktu berjalan sejak soalnya dibuka. Sesi yang ditinggalkan terlalu lama ditutup otomatis, dan jawaban terakhir yang tersimpan yang dinilai.'],
  ['Bagaimana kalau internet putus?', 'Lanjutkan saja. Jawabanmu disimpan di perangkat dan dikirim begitu tersambung. Kalau halamannya telanjur tertutup, buka beranda lalu pilih Lanjut. Waktunya tetap berjalan.'],
  ['Kapan hasilnya keluar?', 'Setelah tahap ketiga selesai, penyelenggara meninjaunya dulu. Begitu dibuka, kamu mendapat pemberitahuan dan hasilnya ada di menu Hasil.'],
  ['Mengapa predikat tidak ditentukan dari skor saja?', 'Benar 8 di soal sulit tidak sama dengan benar 8 di soal mudah. Karena itu predikat melihat jalur yang kamu lewati, sedangkan skor menghitung jawaban yang benar.'],
  ['Kalau tahap 1 belum lulus, apa masih bisa bagus?', 'Bisa. Dari jalur bawah kamu masih dapat mencapai Madya dengan lulus tahap 2 dan 3.'],
  ['Bisakah ujian diulang?', 'Tergantung penyelenggaranya. Tanyakan ke pihak yang memberimu kode.'],
  ['Kapan token terpakai?', 'Saat kamu masuk ujian, bukan saat memeriksa kode. Melanjutkan ujian yang sama tidak memakai token lagi.'],
  ['Apa yang dicatat selama ujian?', 'Jawaban, waktu tiap soal, dan berapa kali kamu meninggalkan layar ujian. Pola yang tidak wajar ditinjau pengawas.'],
  ['Di mana sertifikatnya?', 'Di menu Sertifikat, setelah hasil dibuka dan disetujui admin. Pastikan data dirimu lengkap, karena nama dan nomor identitasmu dicetak di sana.'],
];

export const ExamInfo: FC = () => {
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);
  return (
    <Page title="Cara kerja ujian" scene="examGuide">
      <header className="e-hero">
        <h1>
          Soalnya <Mark color="#1e82ff">menyesuaikan</Mark> kemampuanmu.
        </h1>
        <p className="p">Tiga tahap, masing-masing 12 soal. Benar {PASS} atau lebih, tahap berikutnya lebih sulit. Kurang dari itu, lebih mudah. Geser jumlah jawaban benarnya dan lihat ke mana jalurnya.</p>
      </header>
      <TryRoad />
      <Section title="Lima predikat">
        <p className="p e-lead">
          Dari {GRADES[0]} sampai {GRADES[4]}. Predikat ditentukan jalur dan kelulusanmu di tahap 3, bukan dari skornya saja.
        </p>
        <Grades />
      </Section>
      <Section title="Tiga domain kognitif di setiap tahap">
        <div className="e-doms">
          {DOMAINS.map((d) => (
            <article key={d} style={{ '--c': COLOR[d] } as CSSProperties}>
              <h3>
                {DOMAIN_NAME[d]} <small>{DOMAIN_ABOUT[d]}</small>
              </h3>
              <div className="d" aria-hidden="true">
                <span>
                  {[0, 1, 2, 3].map((i) => (
                    <i key={i} className="x" />
                  ))}
                </span>
              </div>
              <p>{DOMAIN_WORDS[d].what}</p>
              <p className="q">{DOMAIN_WORDS[d].example}</p>
            </article>
          ))}
        </div>
        <p className="p e-lead">Masing-masing 4 soal per tahap. Benar 75% ke atas disebut tinggi, 50 sampai 74% sedang, di bawahnya rendah.</p>
      </Section>
      <div className="e-pair">
        <Section title="Urutan di hari ujian">
          <ol className="e-steps">
            {DAY.map(([title, words]) => (
              <li key={title}>
                <b>{title}</b>
                {words}
              </li>
            ))}
          </ol>
        </Section>
        <Section title="Supaya hasilnya maksimal">
          <ul className="e-tips">
            {TIPS.map(([title, words]) => (
              <li key={title}>
                <b>{title}</b>
                {words}
              </li>
            ))}
          </ul>
        </Section>
      </div>
      <Section title="Yang sering ditanyakan">
        <div className="e-faq">
          {ASKED.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </Section>
      <div className="e-end">
        <h2>Sudah punya kodenya?</h2>
        <Link className="btn bsr" href="/exam">
          Masukkan kode ujian
        </Link>
      </div>
    </Page>
  );
};
