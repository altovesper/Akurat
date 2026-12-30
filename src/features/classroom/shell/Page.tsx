'use client';

import { createContext, FC, ReactNode, useContext, useEffect } from 'react';
import { Backdrop, type Scene } from '../board/Backdrop';

/** True where another frame already draws the page around it, as the admin pages do. */
export const InFrame = createContext(false);

/** One page with the menu above it. `title` goes to the browser tab. */
export const Page: FC<{ title: string; scene: Scene; children: ReactNode; className?: string }> = ({ title, scene, children, className }) => {
  useEffect(() => {
    document.title = `${title} | AKURAT`;
  }, [title]);
  if (useContext(InFrame)) return <div className={className}>{children}</div>;
  return (
    <main id="main-content" className={className}>
      <Backdrop scene={scene} />
      {children}
    </main>
  );
};
