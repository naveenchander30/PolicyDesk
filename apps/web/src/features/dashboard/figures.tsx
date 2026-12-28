import Link from "next/link";
import { DashboardStats } from "./dashboard-queries.server";

const FIGURES: { key: keyof DashboardStats; label: string; href: string }[] = [
  { key: "overduePayments", label: "Overdue payments", href: "/payments?view=overdue" },
  { key: "pendingPayments", label: "Pending payments", href: "/payments" },
  { key: "paidThisMonth", label: "Paid this month", href: "/payments?view=paid" },
  { key: "clients", label: "Clients", href: "/clients" },
  { key: "activePolicies", label: "Active policies", href: "/policies" }
];

/** The five figures of the whole book, each leading to its list. */
export function Figures({ stats }: { stats: DashboardStats }) {
  return (
    <nav className="figures" aria-label="Figures">
      {FIGURES.map(({ key, label, href }) => (
        <Link key={key} href={href}>
          {label} <b>{stats[key]}</b>
        </Link>
      ))}
      {/* The reminders are below the list, which can be long. */}
      <a href="#reminder-heading">Payment reminders</a>
    </nav>
  );
}
