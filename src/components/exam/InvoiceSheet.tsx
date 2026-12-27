import { FC, ReactNode } from 'react';
import Image from 'next/image';
import { formatRupiah, terbilang } from '@/lib/token-orders';

export interface InvoiceData {
  invoiceNo: string;
  orderCode: string;
  createdAtMs: number | null;
  paidAtMs: number | null;
  quantity: number;
  unitPrice: number;
  baseAmount: number;
  uniqueCode: number;
  totalAmount: number;
  balanceAfter: number | null;
  method: string;
  buyer: { name: string; email: string; institution: string };
  seller: { name: string; product: string; tagline: string; contact: string };
  payee: { name: string; nmid: string };
}

const NAVY = '#1a1040';
const RULE = '#D1D5DB';

const longDate = (ms: number | null) =>
  ms ? new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';

const dateTime = (ms: number | null) =>
  ms
    ? `${new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}, pukul ${new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(':', '.')} WIB`
    : '-';

const CAPTION = 'text-[7.5px] font-bold uppercase text-[#6B7280]';
const CAPTION_STYLE = { letterSpacing: '0.16em' } as const;

const Row: FC<{ label: string; children: ReactNode; mono?: boolean; strong?: boolean }> = ({ label, children, mono, strong }) => (
  <tr style={{ borderBottom: '1px solid #E5E7EB' }}>
    <td className="w-[44%] py-[5px] pr-2 align-top text-[9px] text-[#6B7280]">{label}</td>
    <td className={`py-[5px] align-top text-[10px] ${mono ? 'font-mono' : ''} ${strong ? 'font-bold' : 'font-medium'} text-[#1a1040]`}>{children}</td>
  </tr>
);

/**
 * A4 portrait invoice. It shares the certificate's frame (double violet
 * border, corner marks, thin violet-to-gold top rule, serif headings) but is
 * laid out as a formal business document: ruled tables, a navy header row,
 * amount in words and a plain status mark. 794 x 1123 px is A4 at 96 dpi, so
 * the screen and the printed page match.
 */
export const InvoiceSheet: FC<{ data: InvoiceData; host?: string }> = ({ data, host = '' }) => {
  const subtotal = data.baseAmount + data.uniqueCode;

  return (
    <div className="inv-sheet relative mx-auto overflow-hidden bg-white shadow-lg" style={{ width: '794px', height: '1123px' }}>
      {/* Frame */}
      <div className="pointer-events-none absolute" style={{ inset: '8mm', border: '1.5px solid #C4B5FD' }} />
      <div className="pointer-events-none absolute" style={{ inset: '10mm', border: '0.5px solid #E9E2FF' }} />
      {['top-[7mm] left-[7mm]', 'top-[7mm] right-[7mm] scale-x-[-1]', 'bottom-[7mm] left-[7mm] scale-y-[-1]', 'bottom-[7mm] right-[7mm] scale-[-1]'].map((pos, i) => (
        <div key={i} className={`pointer-events-none absolute h-7 w-7 ${pos}`}>
          <svg viewBox="0 0 28 28" fill="none"><path d="M0 28V4C0 1.79 1.79 0 4 0h24" stroke="#C4B5FD" strokeWidth="1.5" /></svg>
        </div>
      ))}
      <div className="absolute left-0 right-0 top-0 h-[3px]" style={{ background: 'linear-gradient(90deg, #6320EE 0%, #8B5CF6 30%, #F59E0B 50%, #8B5CF6 70%, #6320EE 100%)' }} />

      {/* Quiet logo watermark */}
      <div className="pointer-events-none absolute" style={{ top: '40%', left: '50%', transform: 'translate(-50%, -50%)', opacity: 0.035 }}>
        <Image src="/icons/Akurat_Logo.svg" alt="" width={340} height={340} />
      </div>

      <div className="absolute flex flex-col" style={{ inset: '15mm 17mm' }}>
        {/* Letterhead */}
        <header className="flex items-end justify-between pb-3" style={{ borderBottom: `2px solid ${NAVY}` }}>
          <div className="flex items-center gap-3">
            <Image src="/icons/Akurat_Logo.svg" alt="AKURAT" width={42} height={42} />
            <div className="h-8 w-px bg-[#D1D5DB]" />
            <div>
              <p className="font-display text-[19px] font-extrabold leading-tight" style={{ color: NAVY }}>{data.seller.name}</p>
              <p className="text-[8px] font-medium uppercase text-[#6B7280]" style={{ letterSpacing: '0.14em' }}>{data.seller.product} &middot; {data.seller.tagline}</p>
            </div>
          </div>
          <div className="text-right">
            <h1 className="font-bold leading-none" style={{ fontFamily: 'var(--font-cert), serif', fontSize: '34px', letterSpacing: '0.14em', color: NAVY }}>INVOICE</h1>
            <p className="mt-1.5 font-mono text-[10px] font-bold text-[#374151]">{data.invoiceNo}</p>
          </div>
        </header>
        <div className="mt-[3px] h-px" style={{ background: RULE }} />

        {/* Document info + parties */}
        <section className="mt-5 grid grid-cols-2 gap-8">
          <div>
            <p className={CAPTION} style={CAPTION_STYLE}>Ditagihkan kepada</p>
            <div className="mt-1.5 pb-2" style={{ borderBottom: `1px solid ${RULE}` }}>
              <p className="font-bold leading-tight" style={{ fontFamily: 'var(--font-cert), serif', fontSize: '19px', color: NAVY }}>{data.buyer.name || '-'}</p>
            </div>
            <table className="mt-1 w-full"><tbody>
              <Row label="Email">{data.buyer.email || '-'}</Row>
              {data.buyer.institution && <Row label="Institusi">{data.buyer.institution}</Row>}
            </tbody></table>

            <p className={`${CAPTION} mt-5`} style={CAPTION_STYLE}>Penerbit</p>
            <div className="mt-1.5 pb-2" style={{ borderBottom: `1px solid ${RULE}` }}>
              <p className="font-bold leading-tight" style={{ fontFamily: 'var(--font-cert), serif', fontSize: '19px', color: NAVY }}>{data.seller.name}</p>
            </div>
            <table className="mt-1 w-full"><tbody>
              <Row label="Layanan">{data.seller.product}</Row>
              <Row label="Email">{data.seller.contact}</Row>
            </tbody></table>
          </div>

          <div>
            <p className={CAPTION} style={CAPTION_STYLE}>Informasi invoice</p>
            <table className="mt-1.5 w-full" style={{ borderTop: `1px solid ${RULE}` }}><tbody>
              <Row label="Nomor invoice" mono strong>{data.invoiceNo}</Row>
              <Row label="Kode order" mono>{data.orderCode}</Row>
              <Row label="Tanggal order">{longDate(data.createdAtMs)}</Row>
              <Row label="Tanggal pembayaran">{longDate(data.paidAtMs)}</Row>
              <Row label="Metode pembayaran">{data.method}</Row>
              <Row label="Mata uang">Rupiah (IDR)</Row>
            </tbody></table>

            <div className="mx-[3px] mt-4 flex items-center justify-between px-3.5 py-2.5" style={{ border: '1.5px solid #6320EE', outline: '0.5px solid #6320EE', outlineOffset: '2px' }}>
              <div>
                <p className="text-[7.5px] font-bold uppercase text-[#6B7280]" style={CAPTION_STYLE}>Status pembayaran</p>
                <p className="mt-0.5 text-[9px] text-[#6B7280]">Telah divalidasi admin</p>
              </div>
              <p className="font-extrabold text-[#6320EE]" style={{ fontFamily: 'var(--font-display), sans-serif', fontSize: '20px', letterSpacing: '0.2em' }}>LUNAS</p>
            </div>
          </div>
        </section>

        {/* Items */}
        <section className="mt-6">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr style={{ background: NAVY }} className="text-white">
                <th className="w-[34px] px-2 py-2 text-center text-[8px] font-bold uppercase" style={CAPTION_STYLE}>No</th>
                <th className="px-2 py-2 text-[8px] font-bold uppercase" style={CAPTION_STYLE}>Deskripsi</th>
                <th className="w-[56px] px-2 py-2 text-right text-[8px] font-bold uppercase" style={CAPTION_STYLE}>Jumlah</th>
                <th className="w-[104px] px-2 py-2 text-right text-[8px] font-bold uppercase" style={CAPTION_STYLE}>Harga satuan</th>
                <th className="w-[112px] px-2 py-2 text-right text-[8px] font-bold uppercase" style={CAPTION_STYLE}>Jumlah harga</th>
              </tr>
            </thead>
            <tbody className="text-[10px] text-[#374151]">
              <tr style={{ borderBottom: `1px solid ${RULE}` }}>
                <td className="px-2 py-3 text-center align-top tabular-nums">1</td>
                <td className="px-2 py-3 align-top">
                  <p className="text-[11px] font-bold" style={{ color: NAVY }}>Token ujian {data.seller.product}</p>
                  <p className="mt-0.5 text-[8.5px] leading-relaxed text-[#6B7280]">Satu token berlaku untuk satu kali mengikuti ujian. Tidak memiliki batas waktu.</p>
                </td>
                <td className="px-2 py-3 text-right align-top tabular-nums">{data.quantity}</td>
                <td className="px-2 py-3 text-right align-top tabular-nums">{formatRupiah(data.unitPrice)}</td>
                <td className="px-2 py-3 text-right align-top font-semibold tabular-nums" style={{ color: NAVY }}>{formatRupiah(data.baseAmount)}</td>
              </tr>
              <tr style={{ borderBottom: `1px solid ${RULE}` }}>
                <td className="px-2 py-3 text-center align-top tabular-nums">2</td>
                <td className="px-2 py-3 align-top">
                  <p className="text-[11px] font-bold" style={{ color: NAVY }}>Kode unik pembayaran</p>
                  <p className="mt-0.5 text-[8.5px] leading-relaxed text-[#6B7280]">Untuk mencocokkan transfer dengan order ini.</p>
                </td>
                <td className="px-2 py-3 text-right align-top tabular-nums">1</td>
                <td className="px-2 py-3 text-right align-top tabular-nums">{formatRupiah(data.uniqueCode)}</td>
                <td className="px-2 py-3 text-right align-top font-semibold tabular-nums" style={{ color: NAVY }}>{formatRupiah(data.uniqueCode)}</td>
              </tr>
            </tbody>
          </table>

          {/* Totals */}
          <div className="grid grid-cols-[1fr_270px]">
            <div className="pr-6 pt-3">
              <p className={CAPTION} style={CAPTION_STYLE}>Terbilang</p>
              <p className="mt-1 italic leading-snug" style={{ fontFamily: 'var(--font-cert), serif', fontSize: '14px', color: NAVY }}>
                {terbilang(data.totalAmount)}
              </p>
            </div>
            <table className="w-full border-collapse text-[10px]">
              <tbody>
                <tr style={{ borderBottom: `1px solid ${RULE}` }}>
                  <td className="px-2 py-2 text-[#6B7280]">Subtotal</td>
                  <td className="px-2 py-2 text-right tabular-nums text-[#374151]">{formatRupiah(subtotal)}</td>
                </tr>
                <tr style={{ borderBottom: `1px solid ${RULE}` }}>
                  <td className="px-2 py-2 text-[#6B7280]">Pajak</td>
                  <td className="px-2 py-2 text-right text-[#374151]">-</td>
                </tr>
                <tr style={{ borderTop: `2px solid ${NAVY}`, borderBottom: `2px solid ${NAVY}`, background: '#F8F7FF' }}>
                  <td className="px-2 py-2.5 text-[9px] font-bold uppercase" style={{ ...CAPTION_STYLE, color: NAVY }}>Total dibayar</td>
                  <td className="px-2 py-2.5 text-right font-extrabold tabular-nums" style={{ fontFamily: 'var(--font-display), sans-serif', fontSize: '17px', color: NAVY }}>{formatRupiah(data.totalAmount)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Payment + balance */}
        <section className="mt-6 grid grid-cols-2 gap-8">
          <div>
            <p className={CAPTION} style={CAPTION_STYLE}>Rincian pembayaran</p>
            <table className="mt-1.5 w-full" style={{ borderTop: `1px solid ${RULE}` }}><tbody>
              <Row label="Dibayar kepada" strong>{data.payee.name}</Row>
              <Row label="Saluran">QRIS</Row>
              <Row label="NMID" mono>{data.payee.nmid}</Row>
              <Row label="Divalidasi">{dateTime(data.paidAtMs)}</Row>
            </tbody></table>
          </div>
          {data.balanceAfter !== null && (
            <div>
              <p className={CAPTION} style={CAPTION_STYLE}>Rincian saldo token</p>
              <table className="mt-1.5 w-full" style={{ borderTop: `1px solid ${RULE}` }}><tbody>
                <Row label="Saldo sebelumnya">{data.balanceAfter - data.quantity} token</Row>
                <Row label="Token ditambahkan">+{data.quantity} token</Row>
                <Row label="Saldo sekarang" strong>{data.balanceAfter} token</Row>
              </tbody></table>
            </div>
          )}
        </section>

        <div className="flex-1" />

        {/* Notes + authorisation */}
        <section className="grid grid-cols-[1fr_210px] gap-8 pt-3" style={{ borderTop: `1px solid ${RULE}` }}>
          <div>
            <p className={CAPTION} style={CAPTION_STYLE}>Catatan</p>
            <ol className="mt-1.5 list-decimal space-y-0.5 pl-3.5 text-[8.5px] leading-relaxed text-[#6B7280]">
              <li>Dokumen ini adalah bukti pembayaran digital dan bukan faktur pajak.</li>
              <li>Ketentuan pembelian dan pengembalian dana berlaku sesuai {host || 'situs AKURAT'}/terms.</li>
              <li>Untuk pertanyaan, kirim email ke {data.seller.contact} dengan menyebut kode order {data.orderCode}.</li>
            </ol>
          </div>
          <div className="text-center">
            <p className="text-[8.5px] text-[#6B7280]">Disahkan secara elektronik oleh</p>
            <div className="mx-auto mt-1 flex h-[44px] items-center justify-center">
              <Image src="/icons/Akurat_Logo.svg" alt="" width={30} height={30} className="opacity-25" />
            </div>
            <div className="pt-1" style={{ borderTop: `1px solid ${NAVY}` }}>
              <p className="text-[10px] font-bold" style={{ color: NAVY }}>{data.seller.name}</p>
              <p className="text-[7.5px] text-[#6B7280]">Sistem {data.seller.product}</p>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-3 flex items-center justify-between pt-2" style={{ borderTop: `1px solid ${RULE}` }}>
          <p className="text-[7px] leading-relaxed text-[#9CA3AF]">
            Diterbitkan secara digital oleh sistem AKURAT Exam. Dokumen ini sah tanpa tanda tangan basah.
          </p>
          <p className="text-[7px] text-[#9CA3AF]">{data.invoiceNo}{host ? ` \u00B7 ${host}` : ''}</p>
        </footer>
      </div>
    </div>
  );
};
