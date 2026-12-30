'use client';

import { usePathname, useRouter } from 'next/navigation';
import { FC } from 'react';
import { tint } from '../board/palette';
import { useRoom } from '../data';
import { activeClasses } from '../lookup';
import { dayInside, shortDate, today } from '../time';
import { SheetFrame, useSheet } from '../ui/Sheet';
import { Icon, type IconName } from '../ui/icons';
import { ActivityForm, AssignmentForm, ClassSheet, PracticeForm, ShareForm, type Slot } from './forms';
import { QuestionSheet } from './QuestionForm';

interface Choice {
  icon: IconName;
  name: string;
  about: string;
  color: string;
  run: () => void;
}
const Choices: FC<{ items: Choice[] }> = ({ items }) => (
  <div className="pjn">
    {items.map((x) => (
      <button key={x.name} type="button" style={tint(x.color)} onClick={x.run}>
        <i>
          <Icon name={x.icon} />
        </i>
        <b>{x.name}</b>
        <small>{x.about}</small>
      </button>
    ))}
  </div>
);
function useForClass({ day, klass }: Slot): Choice[] {
  const { open } = useSheet();
  const router = useRouter();
  const query = new URLSearchParams({ ...(day ? { hari: day } : {}), ...(klass ? { kelas: klass } : {}) }).toString();
  return [
    { icon: 'task', name: 'Tugas', about: 'Siswa mengirim jawaban, kamu yang menilai', color: 'ungu', run: () => open(<AssignmentForm day={day} klass={klass} />, 'lbr2') },
    { icon: 'exam', name: 'Ujian', about: 'Dinilai otomatis, masuk dengan kode', color: 'merah', run: () => router.push(`/teacher/ujian/buat${query ? `?${query}` : ''}`) },
    { icon: 'practice', name: 'Latihan', about: 'Soal dari bankmu, boleh diulang', color: 'biru', run: () => open(<PracticeForm day={day} klass={klass} />, 'lbr2') },
    { icon: 'material', name: 'Bagikan materi', about: 'Bacaan muncul di kelas', color: 'kuning', run: () => open(<ShareForm day={day} klass={klass} />, 'lbr2') },
    { icon: 'calendar', name: 'Kegiatan lain', about: 'Praktikum, presentasi, atau pengingat', color: 'malam', run: () => open(<ActivityForm day={day} klass={klass} />) },
  ];
}
/** Every kind of class activity starts from here. */
export const AddSheet: FC<Slot> = ({ day, klass }) => (
  <SheetFrame title={day ? `Tambah di ${dayInside(day)}${day === today() ? '' : `, ${shortDate(day)}`}` : 'Tambah kegiatan'}>
    <Choices items={useForClass({ day, klass })} />
  </SheetFrame>
);
export function useAdd() {
  const { open, toast } = useSheet();
  const room = useRoom();
  return (slot: Slot) => {
    if (activeClasses(room).length) return open(<AddSheet {...slot} />, 'lbr2');
    open(<ClassSheet />);
    toast('Buat kelasnya dulu, baru kegiatannya.');
  };
}

const CreateSheet: FC<{ klass?: string }> = ({ klass }) => {
  const { open } = useSheet();
  const router = useRouter();
  const forClass = useForClass({ klass });
  const classes = activeClasses(useRoom());
  const keep: Choice[] = [
    { icon: 'material', name: 'Materi baru', about: 'Susun bacaanmu sendiri', color: 'ungu', run: () => router.push('/teacher/materials/tulis') },
    { icon: 'question', name: 'Soal baru', about: 'Masuk ke bank soal', color: 'merah', run: () => open(<QuestionSheet />, 'lbr') },
    { icon: 'class', name: 'Kelas baru', about: 'Siswa bergabung dengan kode', color: 'biru', run: () => open(<ClassSheet />) },
  ];
  return (
    <SheetFrame title="Buat">
      {classes.length > 0 && (
        <>
          <h3>Untuk kelas</h3>
          <Choices items={forClass} />
          <h3>Untuk disimpan</h3>
        </>
      )}
      <Choices items={keep} />
    </SheetFrame>
  );
};
export const CreateMenu: FC = () => {
  const { open } = useSheet();
  const klass = /^\/teacher\/kelas\/([^/]+)/.exec(usePathname())?.[1];
  return (
    <button type="button" className="btn buat" onClick={() => open(<CreateSheet klass={klass} />, 'lbr2')} aria-label="Buat">
      <Icon name="add" />
      <span>Buat</span>
    </button>
  );
};
