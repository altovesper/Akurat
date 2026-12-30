'use client';

import { useRouter } from 'next/navigation';
import { ChangeEvent, FC, FormEvent, PointerEvent, useEffect, useRef, useState } from 'react';
import { PageLoader } from '@/components/ui/PageLoader';
import { Page } from '@/features/classroom/shell/Page';
import { Icon } from '@/features/classroom/ui/icons';
import { FaceBoard, Field } from '@/features/classroom/ui/kit';
import { SheetFrame, useSheet } from '@/features/classroom/ui/Sheet';
import type { ExamUser } from '@/types/exam-user';
import { identityState, missingFrom, useCall, useParticipant } from '../data';

const PHOTO_MAX = 2 * 1024 * 1024;
/** The square people drag their photo in, in pixels. */
const FRAME = 280;

/** Lets someone choose which part of a photo becomes the square. Arrow keys move it too. */
const PhotoSheet: FC<{ url: string; onDone: (photo: Blob) => Promise<boolean> }> = ({ url, onDone }) => {
  const { close } = useSheet();
  const picture = useRef<HTMLImageElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [spot, setSpot] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const hold = useRef<{ x: number; y: number; from: { x: number; y: number } } | null>(null);
  const scale = size.w ? Math.max(FRAME / size.w, FRAME / size.h) * zoom : 1;
  /** The photo always covers the square. */
  const inside = (x: number, y: number, s = scale) => {
    const [mx, my] = [Math.max(0, (size.w * s - FRAME) / 2), Math.max(0, (size.h * s - FRAME) / 2)];
    return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  };
  const grow = (z: number) => {
    setSpot((p) => inside(p.x, p.y, (scale / zoom) * z));
    setZoom(z);
  };
  const move = (e: PointerEvent) => {
    if (hold.current) setSpot(inside(hold.current.from.x + e.clientX - hold.current.x, hold.current.from.y + e.clientY - hold.current.y));
  };
  const save = async () => {
    const side = FRAME * 2;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const pen = canvas.getContext('2d');
    if (!pen || !picture.current) return;
    pen.imageSmoothingQuality = 'high';
    const [w, h] = [size.w * scale * 2, size.h * scale * 2];
    pen.drawImage(picture.current, side / 2 - w / 2 + spot.x * 2, side / 2 - h / 2 + spot.y * 2, w, h);
    setBusy(true);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92));
    if (blob && (await onDone(blob))) close();
    else setBusy(false);
  };
  return (
    <SheetFrame
      title="Atur fotonya"
      footer={
        <button type="button" className="btn" disabled={busy || !size.w} onClick={() => void save()}>
          {busy ? 'Mengunggah' : 'Pakai foto ini'}
        </button>
      }
    >
      <div className="e-crop">
        <div
          tabIndex={0}
          role="application"
          aria-label="Geser foto dengan jari, mouse, atau tombol panah"
          style={{ width: FRAME, height: FRAME }}
          onPointerDown={(e) => {
            hold.current = { x: e.clientX, y: e.clientY, from: spot };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={move}
          onPointerUp={() => (hold.current = null)}
          onPointerCancel={() => (hold.current = null)}
          onKeyDown={(e) => {
            const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
            if (!step) return;
            e.preventDefault();
            setSpot(inside(spot.x + step[0], spot.y + step[1]));
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={picture}
            src={url}
            alt=""
            draggable={false}
            onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            style={{ width: size.w * scale || FRAME, height: size.h * scale || FRAME, transform: `translate(calc(-50% + ${spot.x}px), calc(-50% + ${spot.y}px))` }}
          />
        </div>
        <label htmlFor="photo-zoom">Perbesar</label>
        <input id="photo-zoom" type="range" min={1} max={3} step={0.05} value={zoom} onChange={(e) => grow(Number(e.target.value))} />
      </div>
    </SheetFrame>
  );
};

type Form = Pick<ExamUser, 'displayName' | 'phoneNumber' | 'gender' | 'birthPlace' | 'birthDate' | 'identityType' | 'identityNumber' | 'institution' | 'address'>;
const formOf = (p: ExamUser): Form => ({
  displayName: p.displayName ?? '',
  phoneNumber: p.phoneNumber ?? '',
  gender: p.gender ?? '',
  birthPlace: p.birthPlace ?? '',
  birthDate: p.birthDate ?? '',
  identityType: p.identityType ?? '',
  identityNumber: p.identityNumber ?? '',
  institution: p.institution ?? '',
  address: p.address ?? '',
});

const Details: FC<{ me: ExamUser }> = ({ me }) => {
  const router = useRouter();
  const { refresh } = useParticipant();
  const { call, act } = useCall();
  const { open, toast } = useSheet();
  const [form, setForm] = useState<Form>(() => formOf(me));
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);
  useEffect(() => setSetup(new URLSearchParams(window.location.search).get('setup') === '1'), []);
  const set = (key: keyof Form) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setWrong('');
  };
  const state = identityState(me);
  const changed = JSON.stringify(form) !== JSON.stringify(formOf(me));

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) return toast('Pilih foto JPG atau PNG.');
    if (file.size > PHOTO_MAX) return toast('Fotonya lebih besar dari 2 MB. Pilih yang lebih kecil.');
    const url = URL.createObjectURL(file);
    open(
      <PhotoSheet
        url={url}
        onDone={(photo) =>
          act(async () => {
            const body = new FormData();
            body.append('photo', photo, 'photo.jpg');
            const { photoURL } = await call<{ photoURL: string }>('/api/exam/profile/photo', { method: 'POST', form: body });
            await call('/api/exam/profile', { method: 'PATCH', body: { photoURL } });
            await refresh();
            URL.revokeObjectURL(url);
          }, 'Fotomu sudah dipasang.')
        }
      />,
      'kcl'
    );
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const missing = missingFrom({ ...me, ...form });
    if (missing.length) return setWrong(`Masih kosong: ${missing.join(', ')}.`);
    setBusy(true);
    const ok = await act(async () => {
      await call('/api/exam/profile', { method: 'PATCH', body: form });
      await refresh();
    }, 'Data dirimu tersimpan.');
    setBusy(false);
    if (ok && setup) router.push('/exam');
  };
  const missing = missingFrom(me);
  return (
    <Page title="Data diri" scene="account">
      <header className="pfl e-pfl">
        <FaceBoard me={{ name: me.displayName || 'Peserta', photo: me.photoURL }} color="biru" />
        <div>
          <h1>{setup && missing.length ? 'Lengkapi data dirimu.' : me.displayName || 'Data diri'}</h1>
          <p>{me.email}</p>
          <div className="br2">
            <input className="sr" type="file" id="exam-photo" accept="image/jpeg,image/png" onChange={pick} />
            <label htmlFor="exam-photo" className="btn l">
              {me.photoURL ? 'Ganti foto' : 'Pasang foto'}
            </label>
          </div>
          <small>Foto dan namamu dicetak di sertifikat. JPG atau PNG, paling besar 2 MB.</small>
        </div>
      </header>
      <form className="e-form" onSubmit={save}>
        <section>
          <h2>Siapa kamu</h2>
          <div className="frm">
            <Field label="Nama lengkap" hint="Tanpa gelar, sama dengan kartu identitasmu.">
              {(id) => <input id={id} type="text" maxLength={120} autoComplete="name" value={form.displayName} onChange={set('displayName')} />}
            </Field>
            <Field label="Nomor telepon">{(id) => <input id={id} type="text" inputMode="tel" maxLength={20} autoComplete="tel" value={form.phoneNumber} onChange={set('phoneNumber')} />}</Field>
            <div className="dr">
              <Field label="Tempat lahir">{(id) => <input id={id} type="text" maxLength={80} value={form.birthPlace} onChange={set('birthPlace')} />}</Field>
              <Field label="Tanggal lahir">{(id) => <input id={id} type="date" value={form.birthDate} onChange={set('birthDate')} />}</Field>
            </div>
            <fieldset className="e-two">
              <legend>Jenis kelamin</legend>
              {(
                [
                  ['L', 'Laki-laki'],
                  ['P', 'Perempuan'],
                ] as const
              ).map(([value, name]) => (
                <label key={value} className="sak">
                  <input type="radio" name="gender" checked={form.gender === value} onChange={() => set('gender')({ target: { value } })} />
                  {name}
                </label>
              ))}
            </fieldset>
          </div>
        </section>
        <section>
          <h2>Identitas resmi</h2>
          <div className="frm">
            <div className="dr">
              <Field label="Jenis identitas">
                {(id) => (
                  <select id={id} value={form.identityType} onChange={set('identityType')}>
                    <option value="">Pilih jenis</option>
                    <option value="NISN">NISN</option>
                    <option value="NIM">NIM</option>
                    <option value="NIK">NIK</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                )}
              </Field>
              <Field label="Nomor">{(id) => <input id={id} type="text" maxLength={40} value={form.identityNumber} onChange={set('identityNumber')} />}</Field>
            </div>
            <Field label="Sekolah atau instansi">{(id) => <input id={id} type="text" maxLength={120} autoComplete="organization" value={form.institution} onChange={set('institution')} />}</Field>
            <Field label="Alamat">{(id) => <textarea id={id} rows={3} maxLength={300} value={form.address} onChange={set('address')} />}</Field>
          </div>
        </section>
        <aside>
          <h2>{state.say}</h2>
          <p className="p">
            {missing.length
              ? `Yang belum ada: ${missing.join(', ')}.`
              : state.tone === 'ok'
                ? 'Data ini yang dipakai di sertifikatmu. Kalau nama atau identitasnya diubah, admin memeriksanya lagi.'
                : state.tone === 'bad'
                  ? me.verificationNotes || 'Ada data yang belum cocok. Perbaiki, lalu simpan lagi.'
                  : 'Kamu tetap bisa ikut ujian. Sertifikat terbit setelah datanya selesai diperiksa.'}
          </p>
          {wrong && (
            <p className="slh" role="alert">
              {wrong}
            </p>
          )}
          <button className="btn" disabled={busy || (!changed && !missing.length)}>
            {!busy && <Icon name="check" />}
            {busy ? 'Menyimpan' : 'Simpan data diri'}
          </button>
        </aside>
      </form>
    </Page>
  );
};

export const ExamProfile: FC = () => {
  const { me } = useParticipant();
  return me ? <Details key={me.uid} me={me} /> : <PageLoader />;
};
