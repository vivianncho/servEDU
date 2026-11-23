// Grant or revoke admin access:  npm run make-admin -- someone@school.edu [--revoke]
import { PrismaClient } from "@prisma/client";

const email = process.argv[2]?.trim().toLowerCase();
const revoke = process.argv.includes("--revoke");
if (!email) {
  console.error("Usage: npm run make-admin -- <email> [--revoke]");
  process.exit(1);
}
const db = new PrismaClient();
const r = await db.user.updateMany({ where: { email }, data: { isAdmin: !revoke } });
console.log(r.count ? `${email} is ${revoke ? "no longer" : "now"} an admin.` : `No account with email ${email}. They need to sign up first.`);
await db.$disconnect();
process.exit(r.count ? 0 : 1);
