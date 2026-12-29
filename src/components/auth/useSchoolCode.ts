'use client';

import { useEffect, useState } from 'react';
import { findSchool } from '@/services/auth';

export const SCHOOL_CODE = 8;
type Answer = { code: string; school: { name: string; city: string | null } | null; problem?: string };

/** Looks a school up as soon as its code is complete. */
export function useSchoolCode() {
  const [code, setCode] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  useEffect(() => {
    if (code.length !== SCHOOL_CODE) return;
    let gone = false;
    const timer = setTimeout(() => {
      findSchool(code)
        .then((school) => { if (!gone) setAnswer({ code, school }); })
        .catch((error: Error) => { if (!gone) setAnswer({ code, school: null, problem: error.message }); });
    }, 250);
    return () => { gone = true; clearTimeout(timer); };
  }, [code]);
  const now = answer?.code === code ? answer : null;
  return {
    code,
    setCode: (value: string) => setCode(value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, SCHOOL_CODE)),
    school: now?.school ?? null,
    wrong: now && !now.school ? now.problem ?? 'Kode itu tidak ditemukan. Cek lagi hurufnya, atau tanya admin AKURAT.' : '',
    checking: code.length === SCHOOL_CODE && !now,
  };
}
export type SchoolCode = ReturnType<typeof useSchoolCode>;
