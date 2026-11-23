import { manualReviewDecisionAction } from "@/app/actions/admin";
import { ActionForm, SubmitButton } from "@/components/client";
import { recentManualDecisions, manualQueue } from "@/server/admin/service";

export default async function VerificationsPage() {
  const [queue, recent] = await Promise.all([manualQueue(), recentManualDecisions()]);
  return (
    <>
      <h1 className="page-h">Manual verification</h1>
      <p className="sub">
        Students without an approved school email send their school and a short note. Approve only when you&apos;re confident they&apos;re enrolled
        (e.g. their school email is pending, or you can confirm through the school). Approved students show &ldquo;Student status reviewed&rdquo;.
        Never ask for ID photos or documents.
      </p>
      {!queue.length && <div className="empty"><h2>All caught up</h2><p>No requests waiting.</p></div>}
      <div className="list">
        {queue.map((r) => (
          <div key={r.id} className="panel">
            <div className="row-line">
              <b>{r.user.firstName} {r.user.lastInitial} · {r.campus.name}</b>
              <span className="sub">{r.createdAt.toLocaleDateString()}</span>
            </div>
            <div className="sub">
              Sign-in email {r.user.email} {r.user.emailVerifiedAt ? "(confirmed)" : "(not confirmed)"} · account created {r.user.createdAt.toLocaleDateString()} ·
              school domains: {r.campus.domains.map((d) => "@" + d.domain).join(", ")}
            </div>
            {r.user.campusId !== r.campusId && <p className="alert error" style={{ margin: 0 }}>The student has since switched schools.</p>}
            <blockquote className="quote">{r.note}</blockquote>
            <ActionForm action={manualReviewDecisionAction} className="form admin-decide">
              <input type="hidden" name="requestId" value={r.id} />
              <input type="text" name="note" placeholder="Note (required to reject; the student sees it)" maxLength={300} />
              <div className="btn-row">
                <SubmitButton className="btn sm" name="decision" value="APPROVE" pendingText="Approving…">Approve</SubmitButton>
                <SubmitButton className="btn sm danger" name="decision" value="REJECT" pendingText="Rejecting…">Reject</SubmitButton>
              </div>
            </ActionForm>
          </div>
        ))}
      </div>
      {recent.length > 0 && (
        <>
          <div className="section-h"><h2>Recently decided</h2></div>
          <table className="admin-table">
            <tbody>
              {recent.map((r) => (
                <tr key={r.id}>
                  <td>{r.decidedAt?.toLocaleDateString()}</td>
                  <td>{r.user.firstName} ({r.user.email})</td>
                  <td>{r.campus.shortName}</td>
                  <td><span className={`pill ${r.status === "APPROVED" ? "ACCEPTED" : "DECLINED"}`}>{r.status.toLowerCase()}</span></td>
                  <td>{r.decisionNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
