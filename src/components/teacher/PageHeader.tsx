import { FC, ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export const headerPrimaryButton =
  'inline-flex items-center gap-2 rounded-xl bg-[#4F6EF7] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#3D5BE0]';
export const headerSecondaryButton =
  'inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] ring-1 ring-[#ECE7DF] transition hover:ring-[#4F6EF7]/40';

export const PageHeader: FC<PageHeaderProps> = ({ title, subtitle, actions }) => (
  <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div className="max-w-xl">
      <h1 className="font-display text-2xl font-extrabold text-[#0F172A] sm:text-[28px]">{title}</h1>
      {subtitle && <p className="mt-1 text-sm leading-relaxed text-[#475569]">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
  </header>
);
