'use client';

import { FC, useEffect, useRef } from 'react';

type Tone = 'ungu' | 'biru' | 'merah' | 'kuning';
type Shape = 'atom' | 'molecule' | 'ring' | 'flask' | 'wave';
/** A pale disc (`angle` is where it fades) or a school shape, both made of dots. */
type Item = { disc: Tone; angle: number; style: string } | { shape: Shape; tone: Tone; style: string };

const PALE: Record<Tone, string> = { ungu: '#ece7ff', biru: '#e3ecff', merah: '#ffeae7', kuning: '#fff4d3' };
const SOFT: Record<Tone, string> = { ungu: '#ddd4fd', biru: '#cfdffe', merah: '#fdd6d2', kuning: '#fde5a4' };

const SHAPES: Record<Shape, (g: CanvasRenderingContext2D) => void> = {
  atom(g) {
    g.lineWidth = 5;
    for (const turn of [0, 60, 120]) {
      g.save();
      g.translate(50, 50);
      g.rotate((turn * Math.PI) / 180);
      g.beginPath();
      g.ellipse(0, 0, 46, 17, 0, 0, 7);
      g.stroke();
      g.beginPath();
      g.arc(46 * Math.cos(1.1), 17 * Math.sin(1.1), 5.5, 0, 7);
      g.fill();
      g.restore();
    }
    g.beginPath();
    g.arc(50, 50, 9, 0, 7);
    g.fill();
  },
  molecule(g) {
    for (const [x, y, r] of [[50, 42, 25], [17, 72, 14], [83, 72, 14]]) {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
  },
  ring(g) {
    g.lineWidth = 6;
    g.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = ((i * 60 - 90) * Math.PI) / 180;
      g[i ? 'lineTo' : 'moveTo'](50 + 40 * Math.cos(a), 50 + 40 * Math.sin(a));
    }
    g.stroke();
    g.beginPath();
    g.arc(50, 50, 22, 0, 7);
    g.stroke();
  },
  flask(g) {
    g.lineWidth = 6;
    g.stroke(new Path2D('M40 8V38L12 86Q9 94 18 94H82Q91 94 88 86L60 38V8M33 8H67'));
    g.fill(new Path2D('M28 62H72L86 90H14Z'));
  },
  wave(g) {
    g.lineWidth = 9;
    for (const d of [-22, 0, 22]) {
      g.beginPath();
      for (let x = 0; x <= 100; x++) g.lineTo(x, 50 + d + 13 * Math.sin(x * 0.126));
      g.stroke();
    }
  },
};

function prepare(canvas: HTMLCanvasElement) {
  const L = canvas.clientWidth;
  if (!L) return null;
  const d = Math.min(1.5, window.devicePixelRatio || 1);
  canvas.width = canvas.height = L * d;
  const g = canvas.getContext('2d')!;
  g.setTransform(d, 0, 0, d, 0, 0);
  return { g, L };
}

function paintDisc(canvas: HTMLCanvasElement, tone: Tone, angle: number) {
  const ready = prepare(canvas);
  if (!ready) return;
  const { g, L } = ready;
  const R = L / 2;
  const [c, s] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  const fade = g.createLinearGradient(R + c * R * 0.25, R + s * R * 0.25, R - c * R * 0.55, R - s * R * 0.55);
  fade.addColorStop(0, `${PALE[tone]}00`);
  fade.addColorStop(1, PALE[tone]);
  g.fillStyle = fade;
  g.beginPath();
  g.arc(R, R, R - 1, 0, 7);
  g.fill();
  g.fillStyle = PALE[tone];
  g.beginPath();
  for (let y = 0, row = 0; y < L; y += 9.5, row++)
    for (let x = (row % 2) * 5.5; x < L; x += 11) {
      const [u, v] = [(x - R) / R, (y - R) / R];
      const r = Math.min(1, Math.max(0, 0.62 - (u * c + v * s) * 0.8)) * 4.4 * Math.max(0, Math.min(1, ((1 - Math.hypot(u, v)) * R) / 14));
      if (r > 0.35) {
        g.moveTo(x + r, y);
        g.arc(x, y, r, 0, 6.2832);
      }
    }
  g.fill();
}

function paintShape(canvas: HTMLCanvasElement, shape: Shape, tone: Tone) {
  const ready = prepare(canvas);
  if (!ready) return;
  const { g, L } = ready;
  const [n, q] = [Math.max(8, Math.round(L / 11)), 4];
  const small = document.createElement('canvas');
  small.width = small.height = n * q;
  const k = small.getContext('2d')!;
  k.scale((n * q) / 100, (n * q) / 100);
  k.fillStyle = k.strokeStyle = '#000';
  k.lineCap = k.lineJoin = 'round';
  SHAPES[shape](k);
  const data = k.getImageData(0, 0, n * q, n * q).data;
  g.fillStyle = SOFT[tone];
  g.beginPath();
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let sum = 0;
      for (let i = 0; i < q * q; i++) sum += data[((y * q + Math.floor(i / q)) * n * q + x * q + (i % q)) * 4 + 3];
      const r = (sum / (q * q * 255)) * 4.5;
      const [X, Y] = [((x + 0.5) * L) / n, ((y + 0.5) * L) / n];
      if (r > 0.5) {
        g.moveTo(X + r, Y);
        g.arc(X, Y, r, 0, 6.2832);
      }
    }
  g.fill();
}

const css = (style: string) => Object.fromEntries(style.split(';').filter(Boolean).map((rule) => rule.split(':').map((x) => x.trim())));

const Figure: FC<{ item: Item }> = ({ item }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const paint = () => ('disc' in item ? paintDisc(canvas, item.disc, item.angle) : paintShape(canvas, item.shape, item.tone));
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [item]);
  return <canvas ref={ref} className="halo" style={css(item.style)} aria-hidden="true" />;
};

const disc = (tone: Tone, angle: number, style: string): Item => ({ disc: tone, angle, style });
const shape = (name: Shape, tone: Tone, style: string): Item => ({ shape: name, tone, style });

/** Every page has its own quiet background, always behind the content. */
const SCENES = {
  home: [disc('ungu', 200, 'width:40vw;right:-11vw;top:-9vw'), disc('biru', 20, 'width:max(34vw,280px);left:-14vw;top:36%'), shape('atom', 'ungu', 'width:max(23vw,210px);right:-8vw;bottom:1%'), shape('flask', 'merah', 'width:max(17vw,170px);left:43vw;bottom:-46px')],
  classes: [disc('biru', 200, 'width:34vw;right:-9vw;top:-9vw'), shape('ring', 'biru', 'width:max(22vw,200px);left:-6vw;bottom:-50px'), shape('molecule', 'ungu', 'width:max(20vw,180px);right:3vw;bottom:-40px')],
  firstClass: [shape('molecule', 'biru', 'width:max(26vw,220px);right:-5vw;bottom:-30px')],
  class: [shape('molecule', 'biru', 'width:max(18vw,170px);right:-3vw;bottom:-40px'), shape('ring', 'ungu', 'width:max(13vw,140px);left:-5vw;bottom:-30px')],
  materials: [disc('merah', 205, 'width:32vw;right:-10vw;top:-10vw'), shape('wave', 'biru', 'width:max(26vw,220px);right:-4vw;bottom:-70px')],
  practice: [disc('biru', 200, 'width:36vw;right:-10vw;top:-10vw'), shape('flask', 'kuning', 'width:max(20vw,190px);right:2vw;bottom:-40px')],
  exam: [disc('ungu', 205, 'width:46vw;right:-13vw;top:-9vw'), shape('atom', 'ungu', 'width:max(27vw,230px);left:-7vw;bottom:-60px')],
  result: [disc('ungu', 200, 'width:36vw;right:-11vw;top:-11vw'), shape('wave', 'biru', 'width:max(18vw,170px);left:-9vw;bottom:-90px')],
  messages: [disc('ungu', 200, 'width:34vw;right:-10vw;top:-10vw'), shape('molecule', 'biru', 'width:max(16vw,160px);left:-4vw;bottom:-30px')],
  account: [disc('biru', 200, 'width:34vw;right:-10vw;top:-10vw')],
  teacherHome: [disc('biru', 200, 'width:40vw;right:-11vw;top:-9vw'), disc('ungu', 20, 'width:26vw;left:-13vw;top:52%'), shape('atom', 'merah', 'width:max(17vw,170px);right:-3vw;bottom:-40px')],
  teacherClasses: [disc('biru', 200, 'width:34vw;right:-9vw;top:-9vw'), shape('ring', 'ungu', 'width:max(17vw,170px);left:-5vw;bottom:-46px'), shape('molecule', 'merah', 'width:max(16vw,160px);right:2vw;bottom:-30px')],
  teacherMaterials: [disc('merah', 205, 'width:34vw;right:-10vw;top:-10vw'), shape('wave', 'biru', 'width:max(26vw,220px);right:-5vw;bottom:-80px'), shape('atom', 'ungu', 'width:max(15vw,150px);left:-6vw;bottom:26%')],
  teacherWrite: [disc('ungu', 205, 'width:34vw;right:-10vw;top:-10vw'), shape('wave', 'merah', 'width:max(22vw,200px);right:3vw;bottom:-50px'), shape('molecule', 'biru', 'width:max(13vw,140px);left:-6vw;bottom:-20px')],
  teacherBank: [disc('kuning', 200, 'width:36vw;right:-11vw;top:-11vw'), shape('flask', 'ungu', 'width:max(15vw,150px);left:-3vw;bottom:-34px'), shape('ring', 'biru', 'width:max(18vw,170px);right:-6vw;bottom:-50px')],
  teacherExams: [disc('biru', 205, 'width:36vw;right:-11vw;top:-8vw'), shape('atom', 'ungu', 'width:max(20vw,180px);right:-3vw;bottom:-50px'), shape('flask', 'merah', 'width:max(12vw,130px);left:-3vw;bottom:-24px')],
  teacherExamForm: [disc('merah', 205, 'width:32vw;right:-10vw;top:-10vw'), shape('atom', 'biru', 'width:max(20vw,180px);right:0;bottom:-40px'), shape('ring', 'ungu', 'width:max(12vw,130px);left:-6vw;bottom:18%')],
  teacherResults: [disc('ungu', 200, 'width:36vw;right:-11vw;top:-11vw'), shape('wave', 'biru', 'width:max(24vw,210px);left:-8vw;bottom:-70px'), shape('molecule', 'merah', 'width:max(14vw,150px);right:-3vw;bottom:-20px')],
  teacherGrading: [disc('biru', 200, 'width:32vw;right:-10vw;top:-10vw'), shape('flask', 'ungu', 'width:max(15vw,150px);left:-2vw;bottom:-40px'), shape('ring', 'merah', 'width:max(14vw,150px);right:-5vw;bottom:-30px')],
  examHome: [disc('biru', 205, 'width:46vw;right:-13vw;top:-9vw'), shape('flask', 'biru', 'width:max(13vw,130px);left:-3vw;bottom:-40px'), shape('atom', 'kuning', 'width:max(13vw,130px);right:-3vw;bottom:-40px')],
  examResult: [disc('biru', 200, 'width:36vw;right:-11vw;top:-11vw'), shape('wave', 'biru', 'width:max(18vw,170px);left:-9vw;bottom:-90px')],
  examToken: [disc('kuning', 200, 'width:34vw;right:-10vw;top:-10vw'), shape('ring', 'biru', 'width:max(13vw,130px);left:-6vw;bottom:-70px')],
  examGuide: [disc('biru', 205, 'width:40vw;right:-12vw;top:-10vw'), shape('molecule', 'ungu', 'width:max(16vw,160px);right:-3vw;bottom:-30px')],
} satisfies Record<string, Item[]>;
export type Scene = keyof typeof SCENES;

export const Backdrop: FC<{ scene: Scene }> = ({ scene }) => (
  <>
    {SCENES[scene].map((item, i) => (
      <Figure key={`${scene}${i}`} item={item} />
    ))}
  </>
);
