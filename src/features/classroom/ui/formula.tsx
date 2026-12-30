'use client';

import 'katex/dist/katex.min.css';
import katex from 'katex';
import 'katex/contrib/mhchem';
import { FC } from 'react';

const Tex: FC<{ tex: string; block?: boolean }> = ({ tex, block }) => (
  <span dangerouslySetInnerHTML={{ __html: katex.renderToString(tex, { throwOnError: false, displayMode: !!block, strict: false }) }} />
);
export default Tex;
