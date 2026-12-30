import nodemailer from 'nodemailer';
import { ADMIN_EMAIL, ALERT_SENDER_EMAIL } from '@/lib/payment-config';

/**
 * Alerts the admin outside the app when a payment needs review. Each channel
 * stays silent until its env vars are set on the server, and nothing here
 * throws: a failed alert must not fail the participant's request.
 *
 * - Email over SMTP, Gmail by default: SMTP_PASS (a Google App Password for
 *   ALERT_SENDER_EMAIL). SMTP_USER, SMTP_HOST and SMTP_PORT override the
 *   Gmail defaults.
 * - Email via the Brevo API instead, when SMTP_PASS is absent: BREVO_API_KEY
 *   and MAIL_FROM. Brevo rewrites free-mail senders such as gmail.com.
 * Alerts go to ADMIN_EMAIL and to the sending account itself. ADMIN_ALERT_EMAIL,
 * one or more addresses separated by commas, replaces both.
 * - Telegram: TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.
 */
export interface AdminAlert {
  subject: string;
  /** Plain text body; also used to build the HTML version. */
  text: string;
  /** Optional button target in the email. */
  link?: { label: string; url: string };
}

const TIMEOUT_MS = 6000;

export function alertRecipients(): string[] {
  const set = (process.env.ADMIN_ALERT_EMAIL ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return set.length ? set : Array.from(new Set([ADMIN_EMAIL, ALERT_SENDER_EMAIL]));
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ADMIN_FOOTER = 'Email otomatis dari AKURAT Exam. Validasi dilakukan di halaman admin, bukan dengan membalas email ini.';
const BUYER_FOOTER = 'Email otomatis dari AKURAT Exam. Ada pertanyaan? Balas email ini dan sebutkan kode pesananmu.';

export function alertEmailHtml(alert: AdminAlert, footer = ADMIN_FOOTER): string {
  const lines = alert.text.split('\n').map((l) => escapeHtml(l)).join('<br>');
  const button = alert.link
    ? `<p style="margin:24px 0 0"><a href="${escapeHtml(alert.link.url)}" style="display:inline-block;background:#5b2be0;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:10px">${escapeHtml(alert.link.label)}</a></p>`
    : '';
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#150c3a;max-width:520px">
<p style="margin:0 0 4px;font-size:18px;font-weight:700">${escapeHtml(alert.subject)}</p>
<p style="margin:12px 0 0">${lines}</p>${button}
<p style="margin:28px 0 0;font-size:12px;color:#5d5679">${footer}</p>
</div>`;
}

async function sendViaSmtp(alert: AdminAlert, to: string[], text: string, pass: string, footer?: string): Promise<boolean> {
  const user = process.env.SMTP_USER || ALERT_SENDER_EMAIL;
  const port = Number(process.env.SMTP_PORT || 465);
  try {
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS * 2,
    });
    await transport.sendMail({
      from: { name: 'AKURAT Exam', address: user },
      to,
      subject: alert.subject,
      text,
      html: alertEmailHtml(alert, footer),
    });
    return true;
  } catch (err) {
    console.error('[admin-alert] smtp failed:', err instanceof Error ? err.message : err);
    return false;
  }
}

/** Whether an email channel is configured, and where alerts go. No secrets. */
export function adminEmailStatus(): { configured: boolean; to: string[]; from: string } {
  const to = alertRecipients();
  if (process.env.SMTP_PASS) return { configured: true, to, from: process.env.SMTP_USER || ALERT_SENDER_EMAIL };
  if (process.env.BREVO_API_KEY && process.env.MAIL_FROM) return { configured: true, to, from: process.env.MAIL_FROM };
  return { configured: false, to, from: ALERT_SENDER_EMAIL };
}

export const sendAdminEmail = (alert: AdminAlert) => sendEmail(alert, alertRecipients());
/** To the person who ordered; replies reach the AKURAT inbox. */
export const sendBuyerEmail = (alert: AdminAlert, to: string) => sendEmail(alert, [to], BUYER_FOOTER);

async function sendEmail(alert: AdminAlert, to: string[], footer?: string): Promise<boolean> {
  const text = alert.link ? `${alert.text}\n\n${alert.link.label}: ${alert.link.url}` : alert.text;

  const smtpPass = process.env.SMTP_PASS;
  if (smtpPass) return sendViaSmtp(alert, to, text, smtpPass, footer);

  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!apiKey || !from) return false;

  try {
    const res = await postJson('https://api.brevo.com/v3/smtp/email', { 'api-key': apiKey }, {
      sender: { name: 'AKURAT Exam', email: from },
      to: to.map((email) => ({ email, name: email })),
      subject: alert.subject,
      textContent: text,
      htmlContent: alertEmailHtml(alert, footer),
    });
    if (!res.ok) {
      console.error('[admin-alert] email rejected:', res.status, (await res.text().catch(() => '')).slice(0, 200));
      return false;
    }
    return true;
  } catch (err) {
    console.error('[admin-alert] email failed:', err instanceof Error ? err.message : err);
    return false;
  }
}

async function sendTelegram(alert: AdminAlert): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  const text = `${alert.subject}\n${alert.text}${alert.link ? `\n${alert.link.url}` : ''}`;
  try {
    await postJson(`https://api.telegram.org/bot${token}/sendMessage`, {}, {
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    });
  } catch (err) {
    console.error('[admin-alert] telegram failed:', err instanceof Error ? err.message : err);
  }
}

/** True when the email went out. */
export async function sendAdminAlert(alert: AdminAlert): Promise<boolean> {
  const [mailed] = await Promise.all([sendAdminEmail(alert), sendTelegram(alert)]);
  return mailed;
}
