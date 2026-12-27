import { Nunito, Onest } from 'next/font/google';

const onest = Onest({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-ak' });
/** Every stroke ends round, like the bars and the dots of the mark. */
const nunito = Nunito({ subsets: ['latin'], weight: ['800', '900'], variable: '--font-ak-d' });

export const akFonts = `${onest.variable} ${nunito.variable}`;
