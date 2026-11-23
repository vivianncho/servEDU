import { redirect } from "next/navigation";
import Link from "next/link";
import { Onboard } from "@/components/Onboard";
import { CodeStep } from "@/components/forms/Onboarding";
import { Icon } from "@/components/ui";
import { safeNext } from "@/server/auth/guards";
import { pendingLogin } from "@/server/auth/login";

/** Step 2: "Check your school inbox." */
export default async function CodePage({ searchParams }: { searchParams: Promise<{ next?: string; dev?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next) ?? undefined;
  const pending = await pendingLogin();
  if (!pending) redirect(`/welcome${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  const dev = process.env.NODE_ENV !== "production" && /^\d{6}$/.test(sp.dev ?? "") ? sp.dev : undefined;
  return (
    <Onboard step={2} back={`/welcome${next ? `?next=${encodeURIComponent(next)}` : ""}`}>
      <span className="ob-icon"><Icon name="mail" /></span>
      <h1>Check your {pending.campusId ? "school " : ""}inbox.</h1>
      <p className="sub">Enter the 6-digit code sent to<br /><b style={{ color: "var(--ink)", fontWeight: 500 }}>{pending.email}</b></p>
      <CodeStep email={pending.email} next={next} devCode={dev} />
      <Link className="sub" href={`/welcome${next ? `?next=${encodeURIComponent(next)}` : ""}`} style={{ textDecoration: "none" }}>Use a different email</Link>
      <h2 style={{ marginTop: 18 }}>Student access, not identity.</h2>
      <p className="sub">A verified school email means someone can access that inbox. It doesn&apos;t verify their identity.</p>
    </Onboard>
  );
}
