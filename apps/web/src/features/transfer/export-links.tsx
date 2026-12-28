const TABLES = [
  { table: "clients", label: "Clients" },
  { table: "policies", label: "Policies" },
  { table: "payments", label: "Payments" }
];

/** Copies of everything, as plain links that work without any script. */
export function ExportLinks() {
  return (
    <section>
      <h2>Export</h2>
      <p>
        One Excel file with all your clients, policies and payments. PolicyDesk can read it again as it is. It does not hold messages,
        reminders, documents or the changes to payments. Commission has an export of its own.
      </p>
      <div className="panel-actions">
        <a className="button button-secondary" href="/api/export" download>Export everything</a>
      </div>
      <p className="export-tables">
        For other programs, as CSV:{" "}
        {TABLES.map(({ table, label }) => <a key={table} href={`/api/export?format=csv&table=${table}`} download>{label}</a>)}
      </p>
    </section>
  );
}
