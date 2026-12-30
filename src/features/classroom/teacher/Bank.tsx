'use client';

import { FC, FormEvent, useRef, useState } from 'react';
import { text } from '../board/Board';
import { tint } from '../board/palette';
import { useAct, useRoom, useView } from '../data';
import { byId } from '../lookup';
import { Page } from '../shell/Page';
import type { BankQuestion, Topic } from '../types';
import { SheetFrame, useSheet } from '../ui/Sheet';
import { AddButton, Empty, Filter, Head, SearchBox, saveFile, usePages, usePhone } from '../ui/kit';
import { Icon } from '../ui/icons';
import { LETTERS } from '../ui/question';
import { Line, Media } from '../ui/rich';
import { groupBy, shelves } from '../student/Materials';
import { topicBoard } from '../student/Practice';
import { QuestionImport } from '../ui/QuestionImport';
import { questionFile, readQuestions } from './files';
import { BANK_COLUMNS, BANK_EXAMPLES, BANK_LISTS, bankReader } from './question-rows';
import { PracticeForm, topicColor } from './forms';
import { KINDS, LEVEL7, QuestionSheet, USED } from './QuestionForm';

export type Source = 'all' | 'global' | 'school' | 'mine';
export const SOURCES: Array<[Source, string]> = [['all', 'Semua'], ['global', 'Global'], ['school', 'Sekolah'], ['mine', 'Buatanmu']];
export const from = (source: Source) => (q: BankQuestion) => source === 'all' || (source === 'mine' ? q.mine : q.scope === source);
/** Seven dots, filled where there is a question of that level. */
export const Levels: FC<{ questions: BankQuestion[] }> = ({ questions }) => (
  <ol className="tjh" aria-hidden="true">
    {LEVEL7.map((name, i) => {
      const n = questions.filter((q) => q.level === i + 1).length;
      return <li key={name} className={n ? 'ok' : ''} title={`${name}: ${n || 'belum ada'} soal`} />;
    })}
  </ol>
);
export const missingLevels = (questions: BankQuestion[]) => LEVEL7.filter((_, i) => !questions.some((q) => q.level === i + 1));
const owner = (q: BankQuestion) =>
  q.scope === 'global' ? 'Dari AKURAT' : !q.mine ? `Dibuat ${q.author}` : q.review === 'pending' ? 'Buatanmu, menunggu ditinjau admin' : q.review === 'rejected' ? `Buatanmu, belum jadi soal global${q.reviewNote ? `. ${q.reviewNote}` : ''}` : 'Buatanmu';

export const QuestionBank: FC = () => {
  const room = useRoom();
  const phone = usePhone();
  const { open } = useSheet();
  const { data, error } = useView('bank', {}, 60_000);
  const [source, setSource] = useState<Source>('all');
  const [shelf, setShelf] = useState('');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const all = data?.questions ?? [];
  const perTopic = new Map(groupBy(all, (q) => q.topicId));
  const { names, of } = shelves(room.topics);
  const q = query.trim().toLowerCase();
  const list = room.topics
    .map((t) => ({ t, questions: (perTopic.get(t.id) ?? []).filter(from(source)) }))
    .filter(({ t, questions }) => (questions.length || (source === 'all' && !perTopic.get(t.id)?.length && !q && t.mine)) && (!shelf || of(t) === shelf) && (!q || `${t.name} ${t.code} ${questions.map((x) => x.stem).join(' ')}`.toLowerCase().includes(q)));
  const [rows, pager] = usePages(list, 7);
  const now = list.find(({ t }) => t.id === chosen) ?? rows[0];
  const count = (s: Source) => all.filter(from(s)).length;
  const searching = !!q || !!shelf;
  return (
    <Page title="Soal" scene="teacherBank">
      <Head title="Soal" action={<AddButton onClick={() => open(<QuestionSheet topicId={now?.t.id} />, 'lbr')}>Buat</AddButton>} end={<SearchBox value={query} onChange={setQuery} label="Cari soal" />}>
        {data ? `${all.length} soal di ${perTopic.size} kompetensi.` : error ? 'Soalnya belum bisa dibuka. Cek internetmu, halaman ini mencoba lagi sendiri.' : 'Mengambil bank soal.'}
      </Head>
      <div className="asl">
        <div className="asb" role="group" aria-label="Asal soal">
          {SOURCES.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={source === k} onClick={() => setSource(k)}>
              {label} <b>{count(k)}</b>
            </button>
          ))}
        </div>
        {names.length > 1 && <Filter value={shelf} onChange={setShelf} label="Pelajaran" options={[['', 'Semua pelajaran'], ...names.map((n) => [n, n] as const)]} />}
        <button type="button" className="lk" onClick={() => open(<BankImport known={all.filter((x) => x.mine).map((x) => x.stem)} />, 'lbr2')}>
          <Icon name="upload" />
          Impor soal
        </button>
        {all.length > 0 && (
          <button type="button" className="lk" onClick={() => open(<QuestionFiles questions={now?.questions ?? []} all={all.filter((x) => x.mine)} topic={now?.t} />, 'sdg')}>
            <Icon name="download" />
            Unduh
          </button>
        )}
      </div>
      {list.length > 0 ? (
        <div className="bs3">
          <div className="bsl">
            {rows.map(({ t, questions }) => (
              <button
                key={t.id}
                type="button"
                style={tint(topicColor(room.materials, t.id))}
                aria-current={t.id === now?.t.id ? 'true' : undefined}
                onClick={() => {
                  setChosen(t.id);
                  if (phone) requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
                }}>
                <b>{t.name}</b>
                <small>{describe(questions, source)}</small>
                <Levels questions={questions} />
              </button>
            ))}
            {pager}
          </div>
          <div id="bsk" ref={panel}>
            {now && <TopicCard key={`${now.t.id}${source}`} topic={now.t} questions={now.questions} all={perTopic.get(now.t.id) ?? []} />}
          </div>
        </div>
      ) : (
        data && (
          <Empty
            board={text('?')}
            color="ungu"
            title={searching ? 'Tidak ada soal yang cocok.' : 'Kamu belum membuat soal.'}
            action={
              <button type="button" className="btn" onClick={() => open(<QuestionSheet />, 'lbr')}>
                Buat soal
              </button>
            }>
            {searching ? 'Coba kata lain, atau pilih Semua.' : 'Soal buatanmu bisa dipakai sendiri, dibagikan ke guru satu sekolah, atau diajukan untuk semua guru.'}
          </Empty>
        )
      )}
    </Page>
  );
};
function describe(questions: BankQuestion[], source: Source) {
  if (!questions.length) return 'Belum ada soal';
  if (source !== 'all') return `${questions.length} soal`;
  const school = questions.filter((q) => q.scope === 'school').length;
  return [questions.length - school && `${questions.length - school} global`, school && `${school} sekolah`].filter(Boolean).join(', ');
}

const TopicCard: FC<{ topic: Topic; questions: BankQuestion[]; all: BankQuestion[] }> = ({ topic: t, questions, all }) => {
  const room = useRoom();
  const { open } = useSheet();
  const color = topicColor(room.materials, t.id);
  const none = missingLevels(all);
  const [rows, pager] = usePages([...questions].sort((a, b) => Number(b.scope === 'school') - Number(a.scope === 'school') || a.level - b.level), 4);
  return (
    <>
      <div className="kpl">
        <h2>
          {t.name}
          {t.code && <small> {t.code}</small>}
        </h2>
        <div className="br2">
          {t.mine && (
            <button type="button" className="lk" onClick={() => open(<TopicSheet topic={t} />, 'sdg')}>
              Ubah kompetensi
            </button>
          )}
          {t.practice.some(Boolean) && (
            <button type="button" className="lk" onClick={() => open(<PracticeForm topicId={t.id} />, 'lbr2')}>
              Jadikan latihan
            </button>
          )}
        </div>
      </div>
      {t.description && <p className="p">{t.description}</p>}
      {none.length > 0 && none.length < 7 && (
        <p className="krg">
          <Icon name="info" />
          <span>Belum ada soal {none.length > 3 ? `di ${none.length} tingkat` : `tingkat ${none.join(', ').toLowerCase()}`}. Ujian yang menyesuaikan siswa butuh ketujuhnya.</span>
        </p>
      )}
      {questions.length ? (
        <>
          {(['school', 'global'] as const).map((scope) => {
            const part = rows.filter((q) => q.scope === scope);
            return part.length ? (
              <div key={scope}>
                <h3 className="asj">
                  <Icon name={scope === 'school' ? 'school' : 'world'} />
                  {scope === 'school' ? 'Soal sekolah' : 'Soal global'}
                  <small>{scope === 'school' ? 'Hanya untuk guru di sekolahmu' : 'Untuk semua guru di AKURAT'}</small>
                </h3>
                <div className="skb">
                  {part.map((q) => (
                    <QuestionCard key={q.id} question={q} color={color} />
                  ))}
                </div>
              </div>
            ) : null;
          })}
          {pager}
        </>
      ) : (
        <Empty
          board={topicBoard(room, t)}
          color={color}
          title={`Belum ada soal ${t.name.toLowerCase()}.`}
          action={
            <button type="button" className="btn" onClick={() => open(<QuestionSheet topicId={t.id} />, 'lbr')}>
              Buat soal pertama
            </button>
          }>
          Mulai dari yang paling mudah. Satu soal pun sudah bisa dipakai latihan.
        </Empty>
      )}
    </>
  );
};
const QuestionCard: FC<{ question: BankQuestion; color: string }> = ({ question: q, color }) => {
  const { open, toast } = useSheet();
  const { me } = useRoom();
  const { act, busy } = useAct();
  const { mutate } = useView('bank', {}, 60_000);
  const editable = (q.mine && q.scope === 'school') || me.role === 'admin';
  const pending = q.review === 'pending';
  return (
    <article style={tint(color)}>
      <header>
        <span>
          {LEVEL7[q.level - 1]}
          {q.kind !== 'single' && `, ${KINDS[q.kind].toLowerCase()}`}
          {q.usedFor !== 'both' && `, ${USED[q.usedFor][0].toLowerCase()} saja`}
        </span>
        <button type="button" className="lk" onClick={() => open(<QuestionSheet question={q} copy={!editable} />, 'lbr')}>
          {editable ? 'Ubah' : 'Salin dan ubah'}
        </button>
      </header>
      {q.intro && (
        <p className="p crt2">
          <Line>{q.intro}</Line>
        </p>
      )}
      <h3>
        <Line>{q.stem}</Line>
      </h3>
      <Media blocks={q.media} color={color} />
      {q.kind === 'short' ? (
        <p className="kn2">
          Jawaban <b><Line>{q.answer.join(' atau ')}</Line></b>
        </p>
      ) : (
        <ul>
          {q.options.map((o, i) => (
            <li key={o.key} className={q.answer.includes(o.key) ? 'bn' : ''}>
              <i>{LETTERS[i]}</i>
              <span>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {o.image && <img src={o.image} alt={o.text ? '' : `Gambar pilihan ${LETTERS[i]}`} />}
                <Line>{o.text}</Line>
              </span>
            </li>
          ))}
        </ul>
      )}
      <footer>
        <span>{owner(q)}</span>
        {q.mine && q.scope === 'school' && (
          <button
            type="button"
            className="lk"
            disabled={busy}
            onClick={async () => {
              if (!(await act('question.propose', { id: q.id, withdraw: pending }, { refresh: false }))) return;
              await mutate();
              toast(pending ? 'Pengajuannya ditarik. Soalnya tetap di soal sekolah.' : 'Diajukan. Setelah disetujui admin, soalnya pindah ke soal global.');
            }}>
            {pending ? 'Tarik pengajuan' : 'Ajukan jadi global'}
          </button>
        )}
      </footer>
    </article>
  );
};

const TopicSheet: FC<{ topic: Topic }> = ({ topic: t }) => {
  const { act, busy } = useAct();
  const { close, toast } = useSheet();
  const [d, setD] = useState({ name: t.name, code: t.code, description: t.description });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!d.name.trim()) return toast('Namanya masih kosong.');
    if (!(await act('topic.save', { id: t.id, ...d }))) return;
    close();
    toast('Perubahan disimpan.');
  };
  return (
    <SheetFrame
      title="Ubah kompetensi"
      footer={
        <button className="btn" form="topic-form" disabled={busy}>
          Simpan
        </button>
      }>
      <form className="frm" id="topic-form" onSubmit={(e) => void save(e)}>
        <div>
          <label htmlFor="t-name">Nama kompetensi</label>
          <input id="t-name" type="text" maxLength={160} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </div>
        <div>
          <label htmlFor="t-code">Kode TP</label>
          <input id="t-code" type="text" maxLength={30} value={d.code} onChange={(e) => setD({ ...d, code: e.target.value })} placeholder="Misalnya TP 11.2" />
        </div>
        <div>
          <label htmlFor="t-about">Tujuan pembelajarannya</label>
          <textarea id="t-about" rows={3} maxLength={500} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />
        </div>
      </form>
    </SheetFrame>
  );
};

const QuestionFiles: FC<{ questions: BankQuestion[]; all: BankQuestion[]; topic?: Topic }> = ({ questions, all, topic }) => {
  const { topics } = useRoom();
  const { close } = useSheet();
  const save = (name: string, list: BankQuestion[]) => (saveFile(`${name}.json`, JSON.stringify(questionFile(list, byId(topics)), null, 2), 'application/json'), close());
  return (
    <SheetFrame title="Unduh soal">
      <p className="p">Berkasnya bisa dimasukkan lagi lewat Impor soal, di akun ini atau akun guru lain.</p>
      <div className="br2 mt">
        {topic && questions.length > 0 && (
          <button type="button" className="btn l" onClick={() => save(`soal ${topic.name}`, questions)}>
            <Icon name="download" />
            Unduh soal {topic.name}
          </button>
        )}
        {all.length > 0 && (
          <button type="button" className="btn l" onClick={() => save('soal buatanku', all)}>
            <Icon name="download" />
            Unduh semua buatanmu
          </button>
        )}
      </div>
    </SheetFrame>
  );
};

/** Excel, Word and CSV with our template, and the .json files this page downloads. */
const BankImport: FC<{ known: string[] }> = ({ known }) => {
  const { topics } = useRoom();
  const { act } = useAct();
  const { close, toast } = useSheet();
  const { mutate } = useView('bank', {}, 60_000);
  const send = async (items: Array<Record<string, unknown>>) => !!(await act('question.import', { items }));
  const old = async (file: File) => {
    const items = readQuestions(await file.text(), topics);
    if (!items) return toast('Berkas itu bukan berkas soal AKURAT.');
    if (!(await send(items))) return;
    await mutate();
    close();
    toast(`${items.length} soal masuk ke bank soalmu.`);
  };
  return <QuestionImport name="Templat bank soal" columns={BANK_COLUMNS} lists={BANK_LISTS} examples={BANK_EXAMPLES} read={bankReader(topics)} known={known} save={send} onDone={() => void mutate()} other={{ accept: '.json', test: /\.json$/i, read: (f) => void old(f) }} />;
};
