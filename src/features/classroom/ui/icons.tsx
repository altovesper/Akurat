import { FC } from 'react';
import {
  Archive, ArrowRight, Minus, BookOpen, Calculator, CalendarDays, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ClipboardList, Clock, Copy, Download, Eye, Flag, Gauge, Globe, GraduationCap,
  Highlighter, History, House, Image as Picture, Info, KeyRound, Landmark, Lock, LogOut, MessageCircle, MonitorUp, Pencil, Pi, Pin, Play, Plus, Reply, RotateCcw, Search, SendHorizontal, Settings,
  Sigma, SquarePlay, SquarePen, Table, Trash2, Type, Undo2, Upload, Users, WifiOff, X, Bell, Link as Chain, TriangleAlert, ShieldCheck, FileText, UserMinus, Ellipsis, type LucideIcon,
} from 'lucide-react';

const ICONS = {
  home: House, class: Users, material: BookOpen, practice: Pencil, exam: GraduationCap, question: Sigma, task: ClipboardList, calendar: CalendarDays, clock: Clock, bell: Bell, chat: MessageCircle,
  add: Plus, less: Minus, arrow: ArrowRight, close: X, check: Check, left: ChevronLeft, right: ChevronRight, up: ChevronUp, down: ChevronDown, search: Search, copy: Copy, download: Download, upload: Upload, trash: Trash2, edit: SquarePen,
  camera: Camera, picture: Picture, formula: Pi, video: SquarePlay, link: Chain, table: Table, highlight: Highlighter, play: Play, lock: Lock, flag: Flag, eye: Eye, screen: MonitorUp, tool: Calculator,
  text: Type, redo: RotateCcw, undo: Undo2, send: SendHorizontal, reply: Reply, pin: Pin, world: Globe, school: Landmark, history: History, info: Info, out: LogOut, offline: WifiOff, speed: Gauge,
  settings: Settings, key: KeyRound, warning: TriangleAlert, shield: ShieldCheck, file: FileText, archive: Archive, leave: UserMinus, color: Highlighter, more: Ellipsis,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof ICONS;

export const Icon: FC<{ name: IconName }> = ({ name }) => {
  const Shape = ICONS[name];
  return <Shape className="ik" strokeWidth={2} aria-hidden="true" />;
};
