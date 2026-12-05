// Send one test email with the settings in .env:  npm run email:test -- you@school.edu
import { getMailer } from "../src/server/email/mailer";

const to = process.argv[2];
if (!to || !to.includes("@")) {
  console.error("Usage: npm run email:test -- you@school.edu");
  process.exit(1);
}
let mailer: ReturnType<typeof getMailer>;
try {
  mailer = getMailer();
} catch (e) {
  console.error("Email isn't set up:", e instanceof Error ? e.message : e);
  process.exit(1);
}
console.log(`Sending a test email to ${to} with EMAIL_PROVIDER=${mailer.name}…`);
mailer
  .send({ to, subject: "ServEDU test email", text: "It works! ServEDU can send email.\n\nSign-in codes will arrive just like this." })
  .then((id) => {
    console.log(mailer.name === "console" ? "Printed above (console mode doesn't deliver real email)." : `Sent${id ? ` (id ${id})` : ""}. Check the inbox and the spam folder.`);
    process.exit(0);
  })
  .catch((e) => {
    console.error("Failed:", e instanceof Error ? e.message : e);
    if (/Invalid login|535|Username and Password not accepted/i.test(String(e))) console.error("Gmail rejected the login: use an app password (not your normal password) with 2-Step Verification on.");
    process.exit(1);
  });
