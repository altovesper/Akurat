import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const smtp = vi.hoisted(() => ({ options: [] as any[], sent: [] as any[], fail: false }));
vi.mock('nodemailer', () => ({
  default: {
    createTransport: (opts: any) => {
      smtp.options.push(opts);
      return {
        sendMail: async (msg: any) => {
          if (smtp.fail) throw new Error('auth failed');
          smtp.sent.push(msg);
          return {};
        },
      };
    },
  },
}));
import { alertEmailHtml, sendAdminAlert, sendAdminEmail } from '@/lib/admin-alert';
import { ADMIN_EMAIL, ALERT_SENDER_EMAIL } from '@/lib/payment-config';

const alert = {
  subject: 'Pembayaran menunggu validasi: AKR-261222-AAAA',
  text: 'Kode order: AKR-261222-AAAA\nPeserta: <b>Ani</b>',
  link: { label: 'Buka halaman pembayaran', url: 'https://e-akurat.com/admin/payments' },
};

const fetchMock = vi.fn();
const ENV_KEYS = ['SMTP_PASS', 'SMTP_USER', 'SMTP_HOST', 'SMTP_PORT', 'BREVO_API_KEY', 'MAIL_FROM', 'ADMIN_ALERT_EMAIL', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'];

beforeEach(() => {
  fetchMock.mockReset();
  smtp.options.length = 0;
  smtp.sent.length = 0;
  smtp.fail = false;
  fetchMock.mockResolvedValue(new Response('{}', { status: 201 }));
  vi.stubGlobal('fetch', fetchMock);
  for (const k of ENV_KEYS) delete process.env[k];
});
afterEach(() => vi.unstubAllGlobals());

/** The admin and the sending account, once each when they are the same. */
const inboxes = Array.from(new Set([ADMIN_EMAIL, ALERT_SENDER_EMAIL]));

describe('sendAdminEmail', () => {
  it('stays silent until the Brevo key and sender are set', async () => {
    expect(await sendAdminEmail(alert)).toBe(false);
    process.env.BREVO_API_KEY = 'k';
    expect(await sendAdminEmail(alert)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends to the admin email through Brevo', async () => {
    process.env.BREVO_API_KEY = 'k';
    process.env.MAIL_FROM = 'noreply@e-akurat.com';
    expect(await sendAdminEmail(alert)).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('k');
    const body = JSON.parse(init.body);
    expect(body.to[0].email).toBe(ADMIN_EMAIL);
    expect(body.sender.email).toBe('noreply@e-akurat.com');
    expect(body.subject).toContain('AKR-261222-AAAA');
    expect(body.textContent).toContain('https://e-akurat.com/admin/payments');
  });

  it('lets ADMIN_ALERT_EMAIL hold several addresses', async () => {
    process.env.SMTP_PASS = 'x';
    process.env.ADMIN_ALERT_EMAIL = 'a@x.id, b@x.id';
    await sendAdminEmail(alert);
    expect(smtp.sent[0].to).toEqual(['a@x.id', 'b@x.id']);
  });

  it('lets ADMIN_ALERT_EMAIL override the recipient', async () => {
    process.env.BREVO_API_KEY = 'k';
    process.env.MAIL_FROM = 'noreply@e-akurat.com';
    process.env.ADMIN_ALERT_EMAIL = 'other@x.id';
    await sendAdminEmail(alert);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).to[0].email).toBe('other@x.id');
  });

  it('never throws when the provider fails', async () => {
    process.env.BREVO_API_KEY = 'k';
    process.env.MAIL_FROM = 'noreply@e-akurat.com';
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    expect(await sendAdminEmail(alert)).toBe(false);
    fetchMock.mockResolvedValueOnce(new Response('bad key', { status: 401 }));
    expect(await sendAdminEmail(alert)).toBe(false);
    err.mockRestore();
  });
});

describe('sendAdminEmail over Gmail SMTP', () => {
  it('sends from the AKURAT account to every admin inbox when SMTP_PASS is set', async () => {
    process.env.SMTP_PASS = 'app-password';
    process.env.BREVO_API_KEY = 'k';
    process.env.MAIL_FROM = 'x@y.id';
    expect(await sendAdminEmail(alert)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(smtp.options[0]).toMatchObject({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: ALERT_SENDER_EMAIL, pass: 'app-password' } });
    expect(smtp.sent[0].to).toEqual(inboxes);
    expect(smtp.sent[0].from.address).toBe(ALERT_SENDER_EMAIL);
    expect(smtp.sent[0].subject).toContain('AKR-261222-AAAA');
    expect(smtp.sent[0].html).toContain('Buka halaman pembayaran');
  });

  it('never throws when Gmail refuses the login', async () => {
    process.env.SMTP_PASS = 'wrong';
    smtp.fail = true;
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await sendAdminEmail(alert)).toBe(false);
    err.mockRestore();
  });
});

describe('alertEmailHtml', () => {
  it('escapes participant text and includes the button', () => {
    const html = alertEmailHtml(alert);
    expect(html).toContain('&lt;b&gt;Ani&lt;/b&gt;');
    expect(html).not.toContain('<b>Ani</b>');
    expect(html).toContain('href="https://e-akurat.com/admin/payments"');
  });
});

describe('sendAdminAlert', () => {
  it('does nothing when no channel is configured', async () => {
    await sendAdminAlert(alert);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses every configured channel', async () => {
    process.env.BREVO_API_KEY = 'k';
    process.env.MAIL_FROM = 'noreply@e-akurat.com';
    process.env.TELEGRAM_BOT_TOKEN = 't';
    process.env.TELEGRAM_CHAT_ID = '1';
    await sendAdminAlert(alert);
    const urls = fetchMock.mock.calls.map((c) => c[0]);
    expect(urls).toContain('https://api.brevo.com/v3/smtp/email');
    expect(urls.some((u: string) => u.startsWith('https://api.telegram.org/bott/'))).toBe(true);
  });
});

describe('adminEmailStatus', () => {
  it('reports the Gmail sender and admin inbox without exposing secrets', async () => {
    const { adminEmailStatus } = await import('@/lib/admin-alert');
    expect(adminEmailStatus()).toEqual({ configured: false, to: inboxes, from: ALERT_SENDER_EMAIL });
    process.env.SMTP_PASS = 'secret';
    const st = adminEmailStatus();
    expect(st.configured).toBe(true);
    expect(JSON.stringify(st)).not.toContain('secret');
  });
});
