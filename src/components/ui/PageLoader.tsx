import { FC } from 'react';
import { DotMark } from '@/components/brand/DotMark';

/** Full-page wait. The line of text only shows when it takes longer than usual. */
export const PageLoader: FC = () => (
  <div className="page-loader" role="status">
    <span className="sr-only">Memuat</span>
    <DotMark moving />
    <p>Masih dimuat. Sepertinya internetnya sedang pelan.</p>
  </div>
);
