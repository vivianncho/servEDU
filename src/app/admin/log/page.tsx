import { auditLog } from "@/server/admin/service";

export default async function LogPage() {
  const log = await auditLog();
  return (
    <>
      <h1 className="page-h">Audit log</h1>
      <p className="sub">Every admin action, newest first (last 100).</p>
      <div className="table-wrap">
        <table className="admin-table">
          <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Target</th><th>Note</th></tr></thead>
          <tbody>
            {log.map((a) => (
              <tr key={a.id}>
                <td>{a.createdAt.toLocaleString()}</td>
                <td>{a.admin.firstName}</td>
                <td><code>{a.action}</code></td>
                <td>{a.targetType.toLowerCase()} <code>{a.targetId.slice(0, 8)}</code></td>
                <td>{a.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
