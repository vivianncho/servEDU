import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/client";
import { BlockButton, ReportButton } from "@/components/forms/SafetyForms";
import { Art, Avatar, Icon, Price, Thumb, VerifiedBadge } from "@/components/ui";
import { durationLabel } from "@/lib/catalog";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/server/auth/guards";
import { getBrowsingCampus } from "@/server/campus/service";
import { providerProfile } from "@/server/listings/queries";
import { hasBlocked } from "@/server/safety/blocks";

export default async function ProviderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const campus = await getBrowsingCampus(user);
  if (!campus) notFound();
  const d = await providerProfile(id, campus, user);
  if (!d) notFound();
  const { provider: p, cards, stats } = d;
  const isSelf = user?.id === p.id;
  const blocked = user && !isSelf ? await hasBlocked(user, p.id) : false;
  const durations = new Map((await db.listing.findMany({ where: { id: { in: cards.map((c) => c.id) } }, select: { id: true, durationMins: true, durationNote: true } })).map((x) => [x.id, durationLabel(x.durationMins, x.durationNote)]));
  const portfolio = cards.flatMap((l) => l.media.map((m) => ({ m, l })));

  return (
    <main className="page rise">
      <div className="sheet-bar">
        <BackButton />
        <span className="bar-title">Student provider</span>
        {user && !isSelf ? (
          <details className="menu">
            <summary className="icon-btn" aria-label="More"><Icon name="dots" /></summary>
            <div className="menu-pop">
              <ReportButton targetType="USER" targetId={p.id} label={`Report ${p.firstName}`} />
              {!blocked && <BlockButton userId={p.id} name={p.firstName} blocked={false} />}
            </div>
          </details>
        ) : <span />}
      </div>
      <div className="pad">
        <div className="prov-head">
          <Avatar p={p} size="lg" />
          <div>
            <h1>{p.firstName} {p.lastInitial && `${p.lastInitial}.`}</h1>
            <VerifiedBadge method={p.studentVerificationMethod} />
            <div className="sub">{[campus.name, p.year, p.major].filter(Boolean).join(" · ")}</div>
          </div>
        </div>

        {blocked ? (
          <div className="panel" style={{ marginTop: 16 }}>
            <b style={{ color: "var(--ink)" }}>You blocked {p.firstName}</b>
            <span className="sub">You won&apos;t see each other&apos;s services, and neither of you can book or message the other.</span>
            <BlockButton userId={p.id} name={p.firstName} blocked />
          </div>
        ) : (
          <>
            {/* No fabricated metrics. */}
            <p className="sub" style={{ margin: "16px 0 12px" }}>
              {stats.avg ? `${stats.avg.toFixed(1)}★ · ${stats.count} review${stats.count === 1 ? "" : "s"}` : "New provider"}
              {" · "}{stats.completed ? `${stats.completed} completed booking${stats.completed === 1 ? "" : "s"}` : "No completed bookings yet"}
            </p>
            {p.bio && <p className="prose">{p.bio}</p>}

            <div className="section-h"><h2>Services</h2></div>
            <div className="svc-list">
              {cards.map((l) => (
                <Link key={l.id} className="row" href={`/listing/${l.id}`} style={{ textDecoration: "none" }}>
                  <Thumb media={l.media[0]} hue={l.hue} category={l.category} />
                  <div className="row-main">
                    <h3 style={{ color: "var(--ink)" }}>{l.title}</h3>
                    <span className="sub" style={{ fontSize: 13 }}><Price pricing={l.pricing} cents={l.priceCents} /> · {durations.get(l.id)}</span>
                    {/today|this week/.test(l.availability) ? <span className="avail-pill quiet">Available this week</span> : !l.rating && <span className="sub">New provider</span>}
                  </div>
                </Link>
              ))}
            </div>

            {cards.length > 0 && (
              <>
                <div className="section-h"><h2>Portfolio</h2></div>
                <div className="portfolio">
                  {portfolio.length
                    ? portfolio.map(({ m, l }) => (
                        <Link key={m.id} className="tile" href={`/listing/${l.id}`} aria-label={`${l.title} ${m.kind === "VIDEO" ? "video" : "photo"}`}>
                          <Thumb media={m} hue={l.hue} category={l.category} />
                        </Link>
                      ))
                    : cards.map((l) => <div key={l.id} className="tile"><Art hue={l.hue} category={l.category} /></div>)}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
