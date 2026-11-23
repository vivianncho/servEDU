/** Big page title + subtitle, as on the Figma tab screens. */
export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="title-block">
      <div className="row-line" style={{ alignItems: "flex-start" }}>
        <h1>{title}</h1>
        {action}
      </div>
      {sub && <p className="sub" style={{ fontSize: 14 }}>{sub}</p>}
    </div>
  );
}
