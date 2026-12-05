// Mailer interface with three adapters:
//   EMAIL_PROVIDER=console  (development only) prints mail to the server log
//   EMAIL_PROVIDER=smtp     sends through any SMTP account, e.g. Gmail with an app password
//                           (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM)
//   EMAIL_PROVIDER=resend   sends through https://resend.com (RESEND_API_KEY, EMAIL_FROM)
import nodemailer from "nodemailer";

export type Mail = { to: string; subject: string; text: string; html?: string };
export interface Mailer {
  readonly name: string;
  /** Returns the provider's message id when it has one. */
  send(msg: Mail): Promise<string | null>;
}

const consoleMailer: Mailer = {
  name: "console",
  async send({ to, subject, text }) {
    if (process.env.VITEST) return null;
    console.log(`\n[mail → ${to}] ${subject}\n${text}\n`);
    return null;
  },
};

function resendMailer(apiKey: string, from: string): Mailer {
  return {
    name: "resend",
    async send({ to, subject, text, html }) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, text, ...(html && { html }) }),
        signal: AbortSignal.timeout(10_000),
      });
      // Resend's error bodies describe the problem (bad key, unverified domain) without echoing the message.
      if (!res.ok) throw new Error(`Resend rejected the email (${res.status}): ${(await res.text()).slice(0, 300)}`);
      const body = (await res.json().catch(() => null)) as { id?: string } | null;
      return body?.id ?? null;
    },
  };
}

let smtpCache: { key: string; mailer: Mailer } | null = null;

function smtpMailer(): Mailer {
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS?.replace(/\s/g, ""); // Google shows app passwords with spaces
  if (!user || !pass) throw new Error("EMAIL_PROVIDER=smtp needs SMTP_USER and SMTP_PASS (for Gmail: your address and an app password).");
  // Gmail (and most providers) only send as the signed-in address: keep the display name, use that address.
  const name = /^\s*"?([^"<]+?)"?\s*</.exec(process.env.EMAIL_FROM ?? "")?.[1] ?? "ServEDU";
  const from = `${name} <${user}>`;
  const key = [host, port, user, pass, from].join("|");
  if (smtpCache?.key === key) return smtpCache.mailer;
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // 465 = TLS from the start; 587 upgrades with STARTTLS
    requireTLS: port !== 465,
    auth: { user, pass },
    tls: { minVersion: "TLSv1.2" },
    pool: true,
    connectionTimeout: 10_000,
    socketTimeout: 15_000,
  });
  const mailer: Mailer = {
    name: "smtp",
    async send({ to, subject, text, html }) {
      const info = await transport.sendMail({ from, to, subject, text, ...(html && { html }) });
      if (info.rejected?.length) throw new Error("The mail server rejected the recipient.");
      return info.messageId ?? null;
    },
  };
  smtpCache = { key, mailer };
  return mailer;
}

export function getMailer(): Mailer {
  const provider = process.env.EMAIL_PROVIDER ?? "console";
  if (provider === "console") {
    // In production the console mailer would write sign-in codes into server logs. Refuse instead.
    if (process.env.NODE_ENV === "production") throw new Error("EMAIL_PROVIDER=console is for development only. Set EMAIL_PROVIDER=smtp (SMTP_USER, SMTP_PASS) or resend (RESEND_API_KEY, EMAIL_FROM).");
    return consoleMailer;
  }
  if (provider === "smtp") return smtpMailer();
  if (provider === "resend") {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!key || !from) throw new Error("EMAIL_PROVIDER=resend needs RESEND_API_KEY and EMAIL_FROM (e.g. \"ServEDU <hello@yourdomain.com>\").");
    return resendMailer(key, from);
  }
  throw new Error(`Unknown EMAIL_PROVIDER "${provider}". Use "console", "smtp" or "resend".`);
}

/** Outside production with the console mailer, codes are also shown on screen. */
export const showCodesOnScreen = () => process.env.NODE_ENV !== "production" && (process.env.EMAIL_PROVIDER ?? "console") === "console";

export const appUrl = (path = "") => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "") + path;
