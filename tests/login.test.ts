// Passwordless sign-in + onboarding against a real DB. next/headers cookies are
// replaced with an in-memory jar (these run outside a request).
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k)! } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string) => void jar.delete(k),
  }),
  headers: async () => new Headers(),
}));

const { db } = await import("@/lib/db");
const { confirmEmailLogin, startEmailLogin, LOGIN_COOKIE } = await import("@/server/auth/login");
const { confirmCampus, finishOnboarding, saveName } = await import("@/server/auth/onboarding");
const { SESSION_COOKIE, readSessionUserId } = await import("@/server/auth/session");
type CurrentUser = import("@/server/auth/guards").CurrentUser;
const load = (id: string) => db.user.findUniqueOrThrow({ where: { id }, include: { campus: true, verifiedCampus: true } }) as Promise<CurrentUser>;

let K: string, L: string;
beforeAll(async () => {
  K = (await db.campus.create({ data: { slug: "kappa", name: "Kappa University", shortName: "Kappa", city: "Kappa City", domains: { create: [{ domain: "kappa.edu" }] } } })).id;
  L = (await db.campus.create({ data: { slug: "lambda", name: "Lambda College", shortName: "Lambda", domains: { create: [{ domain: "lambda.edu" }] } } })).id;
});
beforeEach(() => jar.clear());

async function signIn(email: string, ip = "1.1.1.1") {
  const s = await startEmailLogin(email, ip);
  if (!s.ok) throw new Error(s.error);
  return confirmEmailLogin(s.devCode!);
}

describe("email-code sign-in", () => {
  it("a school email creates a verified account at that school and signs in", async () => {
    const s = await startEmailLogin("Jordan@Kappa.edu", "2.2.2.2");
    expect(s.ok && s.campusName).toBe("Kappa University");
    expect(jar.has(LOGIN_COOKIE)).toBe(true);
    const code = s.ok ? s.devCode! : "";

    const wrong = await confirmEmailLogin(code === "000000" ? "111111" : "000000");
    expect(!wrong.ok && wrong.error).toMatch(/4 tries left/);

    const r = await confirmEmailLogin(code);
    expect(r.ok && r.needsOnboarding).toBe(true);
    expect(jar.has(LOGIN_COOKIE)).toBe(false);
    expect(jar.has(SESSION_COOKIE)).toBe(true);
    const u = await load(await readSessionUserId() ?? "");
    expect(u.email).toBe("jordan@kappa.edu");
    expect(u.verifiedCampusId).toBe(K);
    expect(u.studentVerificationMethod).toBe("SCHOOL_EMAIL");
    expect(u.emailVerifiedAt).not.toBeNull();

    // Code can't be reused.
    expect((await confirmEmailLogin(code)).ok).toBe(false);
  });

  it("a personal email signs in unverified; resend has a cooldown", async () => {
    const s = await startEmailLogin("sam.personal@gmail.com", "3.3.3.3");
    expect(s.ok && s.campusName).toBeNull();
    expect((await startEmailLogin("sam.personal@gmail.com", "3.3.3.3")).ok).toBe(false); // cooldown
    const r = await confirmEmailLogin(s.ok ? s.devCode! : "");
    expect(r.ok).toBe(true);
    const u = await db.user.findUniqueOrThrow({ where: { email: "sam.personal@gmail.com" } });
    expect(u.verifiedCampusId).toBeNull();
  });

  it("returning students skip onboarding; a school email finds an account registered with a personal email", async () => {
    const u = await db.user.create({ data: { email: "pat@gmail.com", schoolEmail: "pat@lambda.edu", firstName: "Pat", campusId: L, verifiedCampusId: L, studentVerifiedAt: new Date(), onboardedAt: new Date() } });
    const r = await signIn("pat@lambda.edu", "4.4.4.4");
    expect(r.ok && r.userId).toBe(u.id);
    expect(r.ok && r.needsOnboarding).toBe(false);
    expect(await db.user.count({ where: { OR: [{ email: "pat@lambda.edu" }, { schoolEmail: "pat@lambda.edu" }] } })).toBe(1);
  });

  it("suspended accounts can't sign in", async () => {
    await db.user.create({ data: { email: "banned@kappa.edu", firstName: "B", status: "SUSPENDED" } });
    const s = await startEmailLogin("banned@kappa.edu", "5.5.5.5");
    expect(!s.ok && s.error).toMatch(/suspended/);
  });
});

describe("onboarding", () => {
  it("a verified student's campus is fixed; finishing sets provider mode from the intent", async () => {
    const r = await signIn("taylor@kappa.edu", "6.6.6.6");
    const id = r.ok ? r.userId : "";
    expect((await confirmCampus(await load(id), L)).ok).toBe(false);
    expect((await confirmCampus(await load(id), K)).ok).toBe(true);
    expect((await finishOnboarding(await load(id), "BOTH")).ok).toBe(false); // name first
    expect((await saveName(await load(id), "  Taylor ")).ok).toBe(true);
    expect((await finishOnboarding(await load(id), "BOTH")).ok).toBe(true);
    const u = await load(id);
    expect(u.firstName).toBe("Taylor");
    expect(u.providerMode).toBe(true);
    expect(u.onboardedAt).not.toBeNull();
  });
});

describe("email log", () => {
  it("records every code email without ever storing the code", async () => {
    const s = await startEmailLogin("logcheck@kappa.edu", "9.9.9.9");
    expect(s.ok).toBe(true);
    const code = s.ok ? s.devCode! : "";
    const row = await db.emailLog.findFirstOrThrow({ where: { to: "logcheck@kappa.edu" } });
    expect(row).toMatchObject({ kind: "LOGIN_CODE", status: "SENT" });
    expect(JSON.stringify(row)).not.toContain(code);
    const v = await db.emailVerification.findFirstOrThrow({ where: { email: "logcheck@kappa.edu" } });
    expect(v.codeHash).not.toContain(code);
  });
});

