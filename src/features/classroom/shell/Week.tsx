'use client';

import { FC, ReactNode, useState } from 'react';
import { shade, tint } from '../board/palette';
import type { AgendaItem, Target } from '../lookup';
import { DAYS, addDays, dayInside, dayName, dayNumber, monday, shortDate, shortDay, today } from '../time';
import { Icon } from '../ui/icons';
import { NumberTile, Row, usePhone } from '../ui/kit';
import { Line } from '../ui/rich';

interface WeekProps {
  items: AgendaItem[];
  onOpen: (target: Target) => void;
  onAdd: (day: string) => void;
  addLabel: string;
  onMove?: (item: AgendaItem, day: string) => void;
  /** Shown when the week has nothing in it. */
  empty: (firstDay: string) => ReactNode;
}
const names = ['Minggu lalu', 'Minggu ini', 'Minggu depan'];

/** One road through the week, with a stop for every day. */
export const Week: FC<WeekProps> = (props) => {
  const { items, onOpen, onAdd, addLabel, onMove, empty } = props;
  const [week, setWeek] = useState(0);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const phone = usePhone();
  const now = today();
  const first = addDays(monday(now), week * 7);
  const days = DAYS.map((_, i) => {
    const day = addDays(first, i);
    return { day, items: items.filter((x) => x.day === day) };
  });
  const total = days.reduce((n, d) => n + d.items.length, 0);
  const move = (by: number) => {
    setWeek(week + by);
    setOpenDay(null);
    setPicked(null);
  };
  const head = (
    <div className="kpl">
      <h2>{names[week + 1] ?? `${shortDate(first)} sampai ${shortDate(addDays(first, 6))}`}</h2>
      <div className="pnh">
        <button type="button" onClick={() => move(-1)} aria-label="Minggu sebelumnya">
          <Icon name="left" />
        </button>
        <button type="button" onClick={() => move(1)} aria-label="Minggu berikutnya">
          <Icon name="right" />
        </button>
      </div>
    </div>
  );
  const card = (x: AgendaItem) => (
    <button
      key={x.key}
      type="button"
      className={`krt ${x.state}`}
      style={tint(x.color)}
      draggable={!!onMove && !!x.move && !phone}
      onDragStart={(e) => e.dataTransfer.setData('text/plain', x.key)}
      onClick={() => onOpen(x.target)}>
      <b>
        <Line>{x.title}</Line>
      </b>
      <small>{x.sub}</small>
      <em>
        {x.state === 'ok' && <Icon name="check" />}
        {x.end}
      </em>
    </button>
  );

  if (phone) {
    const firstBusy = days.findIndex((d) => d.items.length);
    const chosen = picked ?? (week === 0 ? now : days[Math.max(0, firstBusy)].day);
    const here = days.find((d) => d.day === chosen)?.items ?? [];
    const next = days.flatMap((d) => d.items).filter((x) => x.day > chosen && x.state !== 'ok').slice(0, 3);
    return (
      <section className="mgg">
        {head}
        <div className="hrp" role="group" aria-label="Pilih hari">
          {days.map(({ day, items: list }) => (
            <button key={day} type="button" className={day === now ? 'ini' : day < now ? 'lwt' : ''} aria-pressed={day === chosen} aria-label={`${dayName(day)} ${shortDate(day)}, ${list.length || 'tidak ada'} kegiatan`} onClick={() => setPicked(day)}>
              <small>{shortDay(day)}</small>
              <b>{dayNumber(day)}</b>
              <i>
                {list.slice(0, 3).map((x) => (
                  <u key={x.key} style={{ background: shade(x.color).ground }} />
                ))}
              </i>
            </button>
          ))}
        </div>
        {total > 0 && (
          <div className="isih hpi">
            <p className="hpj">{chosen === now ? 'Hari ini' : `${dayName(chosen)}, ${shortDate(chosen)}`}</p>
            {here.length ? here.map(card) : <p className="p">Tidak ada kegiatan di {chosen === now ? 'hari ini' : 'hari itu'}.</p>}
            {next.length > 0 && <p className="hpj">Setelah itu</p>}
            {next.map((x) => (
              <Row key={x.key} tile={<NumberTile color={x.color} look="md1" caption={shortDay(x.day)}>{dayNumber(x.day)}</NumberTile>} title={x.title} sub={`${x.sub}, ${x.end.toLowerCase()}`} onClick={() => onOpen(x.target)} />
            ))}
          </div>
        )}
        {!total && week >= 0 && empty(week ? first : now)}
        {chosen >= now && (
          <button type="button" className="tmb tmbp" onClick={() => onAdd(chosen)}>
            <Icon name="add" />
            <span>
              {addLabel} di {chosen === now ? 'hari ini' : dayName(chosen)}
            </span>
          </button>
        )}
      </section>
    );
  }

  return (
    <section className="mgg">
      {head}
      <ol className="jln" style={{ gridTemplateColumns: days.map((d) => (d.items.length ? 'minmax(0,1.25fr)' : 'minmax(64px,.6fr)')).join(' ') }}>
        {days.map(({ day, items: list }) => {
          const all = openDay === day;
          const drop = onMove && day >= now;
          return (
            <li
              key={day}
              className={`${day === now ? 'ini' : day < now ? 'lwt' : ''} ${list.length ? '' : 'ksn'} ${over === day ? 'tuju' : ''}`}
              onDragOver={(e) => {
                if (!drop) return;
                e.preventDefault();
                if (over !== day) setOver(day);
              }}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const item = items.find((x) => x.key === e.dataTransfer.getData('text/plain'));
                if (drop && item?.move && item.day !== day) onMove(item, day);
              }}>
              <div className="hr">
                <b>{shortDay(day)}</b>
                <span>{shortDate(day)}</span>
              </div>
              <i className="stp" aria-hidden="true" />
              <div className="isih">
                {(all ? list : list.slice(0, 3)).map(card)}
                {list.length > 3 && !all && (
                  <button type="button" className="lk" onClick={() => setOpenDay(day)}>
                    {list.length - 3} lagi
                  </button>
                )}
                {day >= now && (
                  <button type="button" className="tmb" onClick={() => onAdd(day)} aria-label={`${addLabel} untuk ${dayInside(day)}`}>
                    <Icon name="add" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {!total && week >= 0 && empty(week ? first : now)}
      <button type="button" className="lk tmbh" onClick={() => onAdd(week > 0 ? first : now)}>
        <Icon name="add" />
        {addLabel}
      </button>
    </section>
  );
};
