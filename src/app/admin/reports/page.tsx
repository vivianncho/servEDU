import Link from "next/link";
import { reportDecisionAction } from "@/app/actions/admin";
import { ActionForm, SubmitButton } from "@/components/client";
import { reportQueue } from "@/server/admin/service";
import { REPORT_REASONS, type ReportReason } from "@/server/safety/reports";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const view = (await searchParams).view === "closed" ? "CLOSED" : "OPEN";
  const reports = await reportQueue(view);
  return (
    <>
      <h1 className="page-h">Reports</h1>
      <div className="seg" style={{ maxWidth: 280, marginBottom: 12 }}>
        <Link href="/admin/reports" className="seg-link" aria-current={view === "OPEN" ? "page" : undefined}>Open</Link>
        <Link href="/admin/reports?view=closed" className="seg-link" aria-current={view === "CLOSED" ? "page" : undefined}>Closed</Link>
      </div>
      {!reports.length && <div className="empty"><h2>{view === "OPEN" ? "No open reports" : "Nothing closed yet"}</h2></div>}
      <div className="list">
        {reports.map((r) => {
          const t = r.target;
          return (
            <div key={r.id} className="panel">
              <div className="row-line">
                <b>{REPORT_REASONS[r.reason as ReportReason] ?? r.reason}</b>
                <span className="sub">{r.targetType.toLowerCase()} · {r.createdAt.toLocaleString()}</span>
              </div>
              <div className="sub">Reported by {r.reporter.firstName} ({r.reporter.email})</div>
              {r.details && <blockquote className="quote">{r.details}</blockquote>}
              <div className="report-target">
                {t ? (
                  <>
                    <b>{t.label}</b>
                    {t.detail && <div className="sub">{t.detail}</div>}
                    <div className="sub">
                      {t.userStatus === "SUSPENDED" && <span className="pill DECLINED">account suspended</span>}{" "}
                      {t.listing && t.listing.moderation !== "APPROVED" && <span className="pill DECLINED">listing {t.listing.moderation.toLowerCase()}</span>}{" "}
                      {t.review?.hidden && <span className="pill COMPLETED">review hidden</span>}{" "}
                      {t.href && <Link className="text-link" href={t.href}>Open</Link>}
                    </div>
                  </>
                ) : <span className="sub">The reported item was deleted.</span>}
              </div>
              {r.status === "OPEN" ? (
                <ActionForm action={reportDecisionAction} className="form admin-decide">
                  <input type="hidden" name="reportId" value={r.id} />
                  {t?.listing && <input type="hidden" name="listingId" value={t.listing.id} />}
                  {t?.review && <input type="hidden" name="reviewId" value={t.review.id} />}
                  {t?.userId && <input type="hidden" name="userId" value={t.userId} />}
                  <input type="text" name="note" placeholder="Note for the audit log (shown to the provider if you hide a listing)" maxLength={300} />
                  <div className="btn-row">
                    {t?.listing && t.listing.moderation === "APPROVED" && <SubmitButton className="btn sm danger" name="op" value="hide_listing" pendingText="…">Hide listing</SubmitButton>}
                    {t?.review && !t.review.hidden && <SubmitButton className="btn sm danger" name="op" value="hide_review" pendingText="…">Hide review</SubmitButton>}
                    {t?.userId && t.userStatus === "ACTIVE" && <SubmitButton className="btn sm danger" name="op" value="suspend" pendingText="…">Suspend account</SubmitButton>}
                    <SubmitButton className="btn sm" name="op" value="resolve" pendingText="…">Mark resolved</SubmitButton>
                    <SubmitButton className="btn sm ghost" name="op" value="dismiss" pendingText="…">Dismiss</SubmitButton>
                  </div>
                </ActionForm>
              ) : (
                <div className="sub"><span className={`pill ${r.status === "RESOLVED" ? "ACCEPTED" : "COMPLETED"}`}>{r.status.toLowerCase()}</span> {r.resolvedAt?.toLocaleString()} {r.resolution && `· ${r.resolution}`}</div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
