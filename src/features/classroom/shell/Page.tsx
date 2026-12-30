'use client';

import { FC, ReactNode, useEffect } from 'react';
import { Backdrop, type Scene } from '../board/Backdrop';

/** One page with the menu above it. `title` goes to the browser tab. */
export const Page: FC<{ title: string; scene: Scene; children: ReactNode; className?: string }> = ({ title, scene, children, className }) => {
  useEffect(() => {
    document.title = `${title} | AKURAT`;
  }, [title]);
  return (
    <main id="main-content" className={className}>
      <Backdrop scene={scene} />
      {children}
    </main>
  );
};
