'use client';

import { FC, InputHTMLAttributes, ReactNode, useState } from 'react';
import Image from 'next/image';
import { CircleAlert, Eye, EyeOff } from 'lucide-react';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  /** Sits on the same line as the label, for example the reset link. */
  aside?: ReactNode;
  wrong?: string;
}

/** Labelled input. A password can be shown while it is typed. */
export const Field: FC<FieldProps> = ({ id, label, aside, wrong, type = 'text', ...rest }) => {
  const [shown, setShown] = useState(false);
  const secret = type === 'password';
  return (
    <div className="ak-field">
      <div className="ak-field-top"><label htmlFor={id}>{label}</label>{aside}</div>
      <div className="ak-in">
        <input id={id} type={secret && shown ? 'text' : type} aria-invalid={!!wrong || undefined} aria-describedby={wrong ? `${id}-salah` : undefined} {...rest} />
        {secret && (
          <button type="button" aria-pressed={shown} aria-label="Lihat kata sandi" onClick={() => setShown((v) => !v)}>
            {shown ? <EyeOff size={21} aria-hidden="true" /> : <Eye size={21} aria-hidden="true" />}
          </button>
        )}
      </div>
      <Wrong id={id} text={wrong} />
    </div>
  );
};

export const Wrong: FC<{ id: string; text?: string }> = ({ id, text }) => (text ? <p id={`${id}-salah`} className="ak-wrong">{text}</p> : null);

export const Alert: FC<{ text: string }> = ({ text }) => (text ? <div role="alert" className="ak-alert"><CircleAlert size={21} aria-hidden="true" /><span>{text}</span></div> : null);

export const GoogleButton: FC<{ onClick: () => void; disabled: boolean; busy?: boolean }> = ({ onClick, disabled, busy }) => (
  <>
    <button type="button" className="ak-google" onClick={onClick} disabled={disabled}>
      <Image src="/icons/google.svg" alt="" width={20} height={20} />
      {busy ? 'Menghubungkan' : 'Lanjutkan dengan Google'}
    </button>
    <p className="ak-or">atau dengan email</p>
  </>
);
