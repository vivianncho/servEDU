import { emailLog } from "@/server/admin/service";

const KIND: Record<string, string> = { LOGIN_CODE: "Sign-in code", SCHOOL_CODE: "School email code", ACCOUNT_CODE: "Account email code", NOTICE: "Notification" };

/** Every email ServEDU sent: recipient, kind and outcome. Codes and bodies are never stored. */
export default async function EmailsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const { rows, sent, failed, users, verified } = await emailLog(q);
  return (
    <>
      <h1 className="page-h">Emails</h1>
      <p className="sub">
        Every email ServEDU sends, newest first (last 200). Sign-in codes and message bodies are never stored here, and rows are deleted after 180 days.
        {(process.env.EMAIL_PROVIDER ?? "console") === "console" && <> <b>Email is in development mode:</b> messages are printed to the server log instead of being delivered.</>}
      </p>
      <div className="chips" style={{ margin: "12px 0" }}>
        <span className="pill ACCEPTED">{sent} sent</span>
        <span className={`pill ${failed ? "DECLINED" : "COMPLETED"}`}>{failed} failed</span>
        <span className="pill COMPLETED">{users} accounts</span>
        <span className="pill ACCEPTED">{verified} school emails verified</span>
      </div>
      <form className="inline-form" style={{ marginBottom: 12 }}>
        <input type="search" name="q" defaultValue={q} placeholder="Filter by recipient email" aria-label="Filter by recipient email" />
        <button className="btn sm">Filter</button>
      </form>
      <div className="table-wrap">
        <table className="admin-table">
          <thead><tr><th>When</th><th>To</th><th>Kind</th><th>Subject</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.createdAt.toLocaleString()}</td>
                <td>{r.to}</td>
                <td>{KIND[r.kind] ?? r.kind}</td>
                <td>{r.subject}</td>
                <td>
                  <span className={`pill ${r.status === "SENT" ? "ACCEPTED" : "DECLINED"}`}>{r.status === "SENT" ? (r.provider === "console" ? "logged (dev)" : "sent") : "failed"}</span>
                  {r.error && <div className="sub">{r.error}</div>}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="sub">No emails yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
