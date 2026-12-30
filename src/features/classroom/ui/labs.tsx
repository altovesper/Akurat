'use client';

import { FC, useState } from 'react';
import type { Lab } from '../types';
import { Icon } from './icons';
import { AR, atomColor, atomsOf, molarMass, reaction, tally } from './molecule';
import { Line } from './rich';

const number = (n: number, digits = 2) => n.toLocaleString('id-ID', { maximumFractionDigits: digits });

/** Atoms as touching balls: the one that holds the molecule together sits in the middle. */
export const Molecule: FC<{ formula: string; size?: number; faded?: boolean }> = ({ formula, size = 44, faded }) => {
  const atoms = Object.entries(atomsOf(formula));
  const balls = atoms.flatMap(([el, n]) => Array.from({ length: n }, () => el));
  const single = atoms.filter(([el]) => el !== 'H').sort((a, b) => a[1] - b[1] || (AR[b[0]] ?? 0) - (AR[a[0]] ?? 0))[0];
  const radius = (el: string) => (el === 'H' ? 8.5 : 12.5);
  let placed: Array<{ el: string; x: number; y: number }>;
  if (balls.length <= 2 || !single || single[1] > 1) {
    const step = 17;
    const columns = balls.length > 4 ? Math.ceil(Math.sqrt(balls.length)) : balls.length;
    placed = balls.map((el, i) => ({ el, x: 30 + ((i % columns) - (Math.min(columns, balls.length) - 1) / 2) * step, y: 30 + (Math.floor(i / columns) - (Math.ceil(balls.length / columns) - 1) / 2) * step }));
  } else {
    const around = [...balls];
    around.splice(around.indexOf(single[0]), 1);
    const turn = around.length === 2 && around[0] === 'H' ? [0.6, Math.PI - 0.6] : around.map((_, i) => (i / around.length) * 2 * Math.PI + (around.length === 2 ? 0 : -Math.PI / 2));
    placed = [...around.map((el, i) => ({ el, x: 30 + Math.cos(turn[i]) * 16.5, y: 30 + Math.sin(turn[i]) * 16.5 })), { el: single[0], x: 30, y: 30 }];
  }
  return (
    <svg className={faded ? 'mlk sisa' : 'mlk'} viewBox="0 0 60 60" width={size} height={size} aria-hidden="true">
      {placed.map((a, i) => (
        <circle key={i} cx={a.x} cy={a.y} r={radius(a.el)} fill={atomColor(a.el)} />
      ))}
    </svg>
  );
};

const Stepper: FC<{ value: number; onChange: (value: number) => void; label: string; min?: number; max?: number }> = ({ value, onChange, label, min = 1, max = 9 }) => (
  <span className="lb-naik" role="group" aria-label={label}>
    <button type="button" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Kurangi ${label}`}>
      <Icon name="less" />
    </button>
    <output aria-live="polite">{value}</output>
    <button type="button" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`Tambah ${label}`}>
      <Icon name="add" />
    </button>
  </span>
);
const Slide: FC<{ label: string; value: number; min: number; max: number; step: number; shown: string; onChange: (value: number) => void }> = ({ label, value, min, max, step, shown, onChange }) => (
  <label className="lb-geser">
    <span>{label}</span>
    <output>{shown}</output>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
  </label>
);

const Balance: FC<{ lab: Extract<Lab, { kind: 'balance' }> }> = ({ lab }) => {
  const all = [...lab.left, ...lab.right];
  const [numbers, setNumbers] = useState(() => all.map(() => 1));
  const rows = tally(lab.left, lab.right, numbers);
  const done = rows.every((r) => r.left === r.right);
  const smallest = done && numbers.every((n, i) => n === lab.answer[i]);
  const off = rows.find((r) => r.left !== r.right);
  const cell = (formula: string, i: number) => (
    <div key={i} className="lb-zat">
      <div className="lb-mol">
        {Array.from({ length: numbers[i] }, (_, k) => (
          <Molecule key={k} formula={formula} size={numbers[i] > 4 ? 26 : 38} />
        ))}
      </div>
      <b>
        <Line>{`${numbers[i] > 1 ? numbers[i] : ''}${formula}`}</Line>
      </b>
      <Stepper label={`jumlah ${formula}`} value={numbers[i]} onChange={(n) => setNumbers(numbers.map((x, k) => (k === i ? n : x)))} />
    </div>
  );
  return (
    <>
      <h3>Setarakan reaksinya</h3>
      <div className="lb-reaksi">
        <div>{lab.left.map((f, i) => cell(f, i))}</div>
        <Icon name="arrow" />
        <div>{lab.right.map((f, i) => cell(f, i + lab.left.length))}</div>
      </div>
      <ul className="lb-atom">
        {rows.map((r) => (
          <li key={r.el} className={r.left === r.right ? 'pas' : ''}>
            <b style={{ background: atomColor(r.el) }}>{r.el}</b>
            <span>
              kiri {r.left}, kanan {r.right}
            </span>
          </li>
        ))}
      </ul>
      <p className="lb-kata" aria-live="polite">
        {smallest ? (
          <>
            <b>Setara.</b> Tidak ada atom yang hilang atau muncul begitu saja.
          </>
        ) : done ? (
          'Sudah seimbang, tapi angkanya masih bisa dibagi lebih kecil.'
        ) : (
          `Atom ${off!.el} di ${off!.left < off!.right ? 'kiri' : 'kanan'} masih kurang ${Math.abs(off!.left - off!.right)}.`
        )}
      </p>
    </>
  );
};

const Limit: FC<{ lab: Extract<Lab, { kind: 'limit' }> }> = ({ lab }) => {
  const need = lab.answer.slice(0, lab.left.length);
  const [have, setHave] = useState(() => need.map((n, i) => (i ? n * 2 + 1 : n * 3)));
  const { runs, left, first } = reaction(have, need);
  const made = lab.answer.slice(lab.left.length).map((n) => n * runs);
  return (
    <>
      <h3>Siapa yang habis duluan?</h3>
      <div className="lb-batas">
        {lab.left.map((f, i) => (
          <div key={f} className="lb-baris">
            <div>
              <b>
                <Line>{f}</Line>
              </b>
              <Stepper label={`molekul ${f}`} value={have[i]} min={0} max={12} onChange={(n) => setHave(have.map((x, k) => (k === i ? n : x)))} />
            </div>
            <div className="lb-mol">
              {Array.from({ length: have[i] }, (_, k) => (
                <Molecule key={k} formula={f} size={34} faded={k >= have[i] - left[i]} />
              ))}
            </div>
          </div>
        ))}
        {lab.right.map((f, i) => (
          <div key={f} className="lb-baris hsl2">
            <div>
              <b>
                <Line>{f}</Line>
              </b>
              <span>{made[i]} terbentuk</span>
            </div>
            <div className="lb-mol">
              {Array.from({ length: made[i] }, (_, k) => (
                <Molecule key={k} formula={f} size={34} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="lb-kata" aria-live="polite">
        {!runs ? (
          'Belum cukup untuk satu kali reaksi.'
        ) : left.every((x) => !x) ? (
          <>
            <b>Pas.</b> Semua pereaksi habis bersamaan.
          </>
        ) : (
          <>
            <b>
              <Line>{lab.left[first[0]]}</Line> jadi pereaksi pembatas.
            </b>{' '}
            Yang pucat tersisa: <Line>{left.flatMap((n, i) => (n ? [`${n} ${lab.left[i]}`] : [])).join(' dan ')}</Line>.
          </>
        )}
      </p>
    </>
  );
};

const Mole: FC<{ lab: Extract<Lab, { kind: 'mole' }> }> = ({ lab }) => {
  const [mol, setMol] = useState(1);
  const mass = molarMass(lab.formula);
  return (
    <>
      <h3>
        Ambil {lab.name} (<Line>{lab.formula}</Line>)
      </h3>
      <div className="lb-dua">
        <svg className="lb-titik" viewBox="0 0 220 112" aria-hidden="true">
          {Array.from({ length: 50 }, (_, i) => (
            <circle key={i} className={i < Math.round(mol * 10) ? 'on' : ''} cx={20 + (i % 10) * 20} cy={16 + Math.floor(i / 10) * 20} r="7.6" />
          ))}
        </svg>
        <dl className="lb-angka">
          <div>
            <dt>Massa</dt>
            <dd>{number(mol * mass, 1)} g</dd>
          </div>
          <div>
            <dt>Partikel</dt>
            <dd>
              {number(mol * 6.02)} × 10<sup>23</sup>
            </dd>
          </div>
          {lab.gas && (
            <div>
              <dt>Volume di STP</dt>
              <dd>{number(mol * 22.4, 1)} L</dd>
            </div>
          )}
        </dl>
      </div>
      <Slide label="Jumlah zat" value={mol} min={0.1} max={5} step={0.1} shown={`${number(mol, 1)} mol`} onChange={setMol} />
      <p className="lb-kata">
        Setiap bulatan 0,1 mol. Satu mol {lab.name} selalu {number(mass, 1)} g.
      </p>
    </>
  );
};

/** Fixed places in the glass, so the same particles only spread out when water is added. */
const PLACES = Array.from({ length: 60 }, (_, i) => [((i * 0.7548776662) % 1) * 0.88 + 0.06, ((i * 0.5698402909) % 1) * 0.86 + 0.07]);
const Dilute: FC = () => {
  const [start, setStart] = useState(100);
  const [end, setEnd] = useState(250);
  const total = Math.max(start, end);
  const strong = 2;
  const after = (strong * start) / total;
  const glass = (volume: number, value: number, name: string) => {
    const height = 14 + (volume / 500) * 116;
    return (
      <figure>
        <svg viewBox="0 0 150 160" aria-hidden="true">
          <rect x="17" y={148 - height} width="116" height={height} rx="8" fill="#8a67ee" opacity={0.16 + (value / strong) * 0.62} />
          {PLACES.slice(0, Math.round((strong * start) / 5)).map(([x, y], i) => (
            <circle key={i} cx={17 + x * 116} cy={148 - height + y * height} r="2.9" fill="#1b0c55" />
          ))}
          <path d="M12 12H138M16 12V138Q16 150 28 150H122Q134 150 134 138V12" fill="none" stroke="#150c3a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          {[1, 2, 3, 4].map((k) => (
            <path key={k} d={`M118 ${148 - 14 - k * 23.2}H132`} stroke="#150c3a" strokeWidth="2.5" strokeLinecap="round" />
          ))}
        </svg>
        <figcaption>
          <b>{number(value)} M</b>
          {name}, {number(volume)} mL
        </figcaption>
      </figure>
    );
  };
  return (
    <>
      <h3>Encerkan larutannya</h3>
      <div className="lb-gelas">
        {glass(start, strong, 'Awal')}
        <Icon name="arrow" />
        {glass(total, after, 'Setelah ditambah air')}
      </div>
      <Slide label="Larutan 2 M yang diambil" value={start} min={25} max={150} step={25} shown={`${start} mL`} onChange={setStart} />
      <Slide label="Volume akhir" value={total} min={150} max={500} step={25} shown={`${total} mL`} onChange={setEnd} />
      <p className="lb-kata" aria-live="polite">
        Titik zat terlarutnya tetap {Math.round((strong * start) / 5)}, hanya ruangnya yang bertambah: 2 × {start} = {number(after)} × {total}.
      </p>
    </>
  );
};

const MassBuilder: FC<{ lab: Extract<Lab, { kind: 'mass' }> }> = ({ lab }) => {
  const goal = lab.target ? atomsOf(lab.target) : null;
  const elements = goal ? Object.keys(goal) : ['H', 'C', 'N', 'O'];
  const [count, setCount] = useState<Record<string, number>>(() => Object.fromEntries(elements.map((el) => [el, goal ? 0 : 1])));
  const used = elements.filter((el) => count[el]);
  const total = used.reduce((sum, el) => sum + AR[el] * count[el], 0);
  const done = goal && elements.every((el) => count[el] === goal[el]);
  return (
    <>
      <h3>
        {lab.target ? (
          <>
            Susun <Line>{lab.target}</Line>
          </>
        ) : (
          'Susun molekulmu'
        )}
      </h3>
      <div className="lb-susun">
        {elements.map((el) => (
          <div key={el}>
            <b style={{ background: atomColor(el) }}>{el}</b>
            <small>Ar {number(AR[el], 1)}</small>
            <Stepper label={`atom ${el}`} value={count[el]} min={0} max={24} onChange={(n) => setCount({ ...count, [el]: n })} />
            <span>{number(AR[el] * count[el], 1)}</span>
          </div>
        ))}
      </div>
      <p className="lb-kata" aria-live="polite">
        {used.length ? (
          <>
            <b>Mr = {number(total, 1)}.</b> {used.map((el) => `${count[el]} × ${number(AR[el], 1)}`).join(' + ')}
            {done ? `. Jadi satu molnya ${number(total, 1)} gram.` : ''}
          </>
        ) : (
          'Tambahkan atomnya sesuai angka kecil di rumusnya.'
        )}
      </p>
    </>
  );
};

const FIRST_TWENTY = 'H Hidrogen,He Helium,Li Litium,Be Berilium,B Boron,C Karbon,N Nitrogen,O Oksigen,F Fluorin,Ne Neon,Na Natrium,Mg Magnesium,Al Aluminium,Si Silikon,P Fosfor,S Belerang,Cl Klorin,Ar Argon,K Kalium,Ca Kalsium'
  .split(',')
  .map((e) => e.split(' '));
const Shells: FC<{ start?: number }> = ({ start = 11 }) => {
  const [z, setZ] = useState(Math.min(20, Math.max(1, start)));
  let left = z;
  const shells = [2, 8, 8, 2]
    .map((room) => {
      const n = Math.min(room, left);
      left -= n;
      return n;
    })
    .filter(Boolean);
  const [symbol, name] = FIRST_TWENTY[z - 1];
  const outer = shells[shells.length - 1];
  const full = outer === 8 || z === 2;
  return (
    <>
      <h3>Isi kulitnya satu per satu</h3>
      <div className="lb-kulit">
        <svg viewBox="0 0 240 240" aria-hidden="true">
          {shells.map((n, k) => {
            const r = 44 + k * 23;
            return (
              <g key={k}>
                <circle cx="120" cy="120" r={r} fill="none" stroke="#c9bdf3" strokeWidth="2" />
                {Array.from({ length: n }, (_, i) => {
                  const a = (i / n) * 2 * Math.PI - Math.PI / 2;
                  return (
                    <circle
                      key={i}
                      cx={(120 + Math.cos(a) * r).toFixed(2)}
                      cy={(120 + Math.sin(a) * r).toFixed(2)}
                      r="6.5"
                      fill={k === shells.length - 1 ? '#fec41f' : '#5b2be0'}
                      stroke={k === shells.length - 1 ? '#150c3a' : 'none'}
                      strokeWidth="1.5"
                    />
                  );
                })}
              </g>
            );
          })}
          <circle cx="120" cy="120" r="27" fill="#175cf0" />
          <text x="120" y="129" textAnchor="middle" fill="#fff" fontFamily="Nunito" fontWeight="900" fontSize="25">
            {symbol}
          </text>
        </svg>
        <p className="lb-kata" aria-live="polite">
          <b>
            {name}: {shells.join(', ')}
          </b>
          {full ? 'Kulit terluarnya penuh, jadi ia hampir tidak bereaksi.' : `Elektron valensinya ${outer}, yang kuning. Ada di periode ${shells.length}.`}
        </p>
      </div>
      <Slide label="Nomor atom" value={z} min={1} max={20} step={1} shown={`${z}`} onChange={setZ} />
    </>
  );
};

const POWER = (n: number) =>
  String(n)
    .replace(/-/g, '⁻')
    .replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]);
const NEAR: Record<number, string> = {
  1: 'asam lambung',
  2: 'air jeruk nipis',
  3: 'cuka makan',
  4: 'air tomat',
  5: 'kopi hitam',
  6: 'air hujan',
  7: 'air murni',
  8: 'air laut',
  9: 'larutan soda kue',
  10: 'air sabun',
  11: 'larutan amonia',
  12: 'air kapur',
  13: 'pembersih saluran',
};
const Acidity: FC = () => {
  const [ph, setPh] = useState(3);
  // Half the dots at pH 7, one step moves a tenth of them: the scale itself is what the sentence explains.
  const acid = Math.round(((14 - ph) / 14) * PLACES.length);
  return (
    <>
      <h3>Geser pH-nya</h3>
      <div className="lb-ph">
        <svg viewBox="0 0 320 130" aria-hidden="true">
          <rect width="320" height="130" rx="14" fill="#fff" />
          {PLACES.map(([x, y], i) => (
            <circle key={i} cx={(14 + x * 292).toFixed(1)} cy={(14 + y * 102).toFixed(1)} r="5" fill={i < acid ? '#f0443a' : '#5b2be0'} />
          ))}
        </svg>
        <p>
          <b>pH {ph}</b>
          {ph < 7 ? 'Asam' : ph > 7 ? 'Basa' : 'Netral'}, seperti {NEAR[ph]}
        </p>
      </div>
      <Slide label="pH" value={ph} min={1} max={13} step={1} shown={String(ph)} onChange={setPh} />
      <p className="lb-kata" aria-live="polite">
        [H⁺] = 10{POWER(-ph)} M dan [OH⁻] = 10{POWER(ph - 14)} M. {ph === 7 ? 'Keduanya sama banyak.' : `Dibanding air murni, ${ph < 7 ? 'H⁺' : 'OH⁻'}-nya ${number(10 ** Math.abs(7 - ph))} kali lebih banyak.`}
      </p>
    </>
  );
};

const LabBox: FC<{ lab: Lab }> = ({ lab }) => (
  <section className={`lab lab-${lab.kind}`}>
    {lab.kind === 'balance' && <Balance lab={lab} />}
    {lab.kind === 'limit' && <Limit lab={lab} />}
    {lab.kind === 'mole' && <Mole lab={lab} />}
    {lab.kind === 'dilute' && <Dilute />}
    {lab.kind === 'mass' && <MassBuilder lab={lab} />}
    {lab.kind === 'shell' && <Shells start={lab.start} />}
    {lab.kind === 'ph' && <Acidity />}
  </section>
);
export default LabBox;
