// Mailer interface with two adapters:
//   EMAIL_PROVIDER=console  (default) prints mail to the server log
//   EMAIL_PROVIDER=resend   sends through https://resend.com (RESEND_API_KEY, EMAIL_FROM)

export type Mail = { to: string; subject: string; text: string };
export interface Mailer {
  send(msg: Mail): Promise<void>;
}

const consoleMailer: Mailer = {
  async send({ to, subject, text }) {
    if (process.env.VITEST) return;
    console.log(`\n[mail → ${to}] ${subject}\n${text}\n`);
  },
};

function resendMailer(apiKey: string, from: string): Mailer {
  return {
    async send({ to, subject, text }) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Resend rejected the email (${res.status}): ${(await res.text()).slice(0, 300)}`);
    },
  };
}

export function getMailer(): Mailer {
  const provider = process.env.EMAIL_PROVIDER ?? "console";
  if (provider === "console") return consoleMailer;
  if (provider === "resend") {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!key || !from) throw new Error("EMAIL_PROVIDER=resend needs RESEND_API_KEY and EMAIL_FROM (e.g. \"ServEDU <hello@yourdomain.com>\").");
    return resendMailer(key, from);
  }
  throw new Error(`Unknown EMAIL_PROVIDER "${provider}". Use "console" or "resend".`);
}

/** Outside production with the console mailer, codes are also shown on screen. */
export const showCodesOnScreen = () => process.env.NODE_ENV !== "production" && (process.env.EMAIL_PROVIDER ?? "console") === "console";

export const appUrl = (path = "") => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "") + path;
