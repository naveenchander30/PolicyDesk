import Link from "next/link";
import { BookFigures } from "./figures-queries.server";

const FIGURES: { key: keyof BookFigures; label: string; href: string }[] = [
  { key: "overduePayments", label: "Overdue payments", href: "/payments?view=overdue" },
  { key: "pendingPayments", label: "Pending payments", href: "/payments" },
  { key: "paidThisMonth", label: "Paid this month", href: "/payments?view=paid" },
  { key: "clients", label: "Clients", href: "/clients" },
  { key: "activePolicies", label: "Active policies", href: "/policies" }
];

/** The five figures of the whole book, each leading to its list. */
export function Figures({ stats }: { stats: BookFigures }) {
  return (
    <nav className="figures" aria-label="Figures">
      {FIGURES.map(({ key, label, href }) => (
        <Link key={key} href={href}>
          {label} <b>{stats[key].toLocaleString("en-IN")}</b>
        </Link>
      ))}
    </nav>
  );
}
