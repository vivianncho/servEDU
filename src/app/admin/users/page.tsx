import { userStatusAction } from "@/app/actions/admin";
import { ActionForm, SubmitButton } from "@/components/client";
import { searchUsers } from "@/server/admin/service";

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = (await searchParams).q ?? "";
  const users = await searchUsers(q);
  return (
    <>
      <h1 className="page-h">Users</h1>
      <form className="inline-form" style={{ marginBottom: 12 }}>
        <input type="search" name="q" defaultValue={q} placeholder="Search by name or email" aria-label="Search users" />
        <button className="btn sm">Search</button>
      </form>
      <p className="sub">{q ? `${users.length} result${users.length === 1 ? "" : "s"}` : "Showing suspended accounts. Search to find anyone."}</p>
      <div className="list">
        {users.map((u) => (
          <div key={u.id} className="panel">
            <div className="row-line">
              <b>{u.firstName} {u.lastInitial} {u.isAdmin && <span className="pill COMPLETED">admin</span>}</b>
              <span className={`pill ${u.status === "ACTIVE" ? "ACCEPTED" : "DECLINED"}`}>{u.status.toLowerCase()}</span>
            </div>
            <div className="sub">
              {u.email}{u.schoolEmail && u.schoolEmail !== u.email ? ` · school: ${u.schoolEmail}` : ""} · joined {u.createdAt.toLocaleDateString()}
            </div>
            <div className="sub">
              {u.verifiedCampus ? `Verified at ${u.verifiedCampus.shortName} (${u.studentVerificationMethod === "MANUAL_REVIEW" ? "manual review" : "school email"})` : `Not verified${u.campus ? ` · chose ${u.campus.shortName}` : ""}`}
              {" · "}{u._count.listings} listings · {u._count.bookingsMade} bookings made
            </div>
            {!u.isAdmin && (
              <ActionForm action={userStatusAction} className="form admin-decide">
                <input type="hidden" name="userId" value={u.id} />
                {u.status === "ACTIVE" ? (
                  <>
                    <input type="text" name="note" placeholder="Reason (required, for the audit log)" maxLength={300} />
                    <div className="btn-row"><SubmitButton className="btn sm danger" name="status" value="SUSPENDED" pendingText="…">Suspend</SubmitButton></div>
                  </>
                ) : (
                  <>
                    <input type="text" name="note" placeholder="Note (optional)" maxLength={300} />
                    <div className="btn-row"><SubmitButton className="btn sm" name="status" value="ACTIVE" pendingText="…">Reinstate</SubmitButton></div>
                  </>
                )}
              </ActionForm>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
