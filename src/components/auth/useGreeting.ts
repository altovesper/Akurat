'use client';

import { useCallback, useEffect, useState } from 'react';
import { dropName, keptName } from '@/lib/name-atom';

/** Who was here last on this device, and what part of the day it is. Both only exist in the browser. */
export function useGreeting() {
  const [name, setName] = useState('');
  const [hello, setHello] = useState('Selamat datang,');
  useEffect(() => {
    setName(keptName());
    const h = new Date().getHours();
    setHello(h < 4 ? 'Masih melek,' : h < 11 ? 'Selamat pagi,' : h < 15 ? 'Selamat siang,' : h < 18 ? 'Selamat sore,' : 'Selamat malam,');
  }, []);
  const forget = useCallback(() => { dropName(); setName(''); }, []);
  return { name, hello, forget };
}

/** Follows a value once it has been left alone for a moment. */
export function useSettled<T>(value: T, ms = 380): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const id = setTimeout(() => setSettled(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return settled;
}
