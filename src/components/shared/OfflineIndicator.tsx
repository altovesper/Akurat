'use client';

import { FC, useEffect, useState } from 'react';

type State = 'online' | 'offline' | 'back';

/** Quiet while online. Grey dots while the line is down, coloured ones once it returns. */
export const OfflineIndicator: FC = () => {
  const [state, setState] = useState<State>('online');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    if (!navigator.onLine) setState('offline');
    const onOffline = () => { clearTimeout(timer); setState('offline'); };
    const onOnline = () => { setState('back'); timer = setTimeout(() => setState('online'), 2600); };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  return (
    <div role="status" className="net-bar" data-state={state}>
      {state !== 'online' && (
        <>
          <span className="net-dots" aria-hidden="true"><i /><i /><i /><i /><i /></span>
          {state === 'offline' ? 'Internetmu putus. Jangan tutup halaman ini, tunggu sampai tersambung lagi.' : 'Sudah tersambung lagi.'}
        </>
      )}
    </div>
  );
};
