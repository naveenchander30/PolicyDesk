import Link from "next/link";
import { DashboardStats } from "./dashboard-queries.server";

export interface DashboardWidgetsProps {
  stats: DashboardStats;
}

const cards: { key: keyof DashboardStats; label: string; href: string; icon: string; color: string }[] = [
  { key: "overduePayments", label: "Overdue payments", href: "/payments?view=overdue", icon: "⚠️", color: "var(--error)" },
  { key: "pendingPayments", label: "Pending payments", href: "/payments", icon: "⏳", color: "var(--tertiary-container)" },
  { key: "paidThisMonth", label: "Paid this month", href: "/payments?view=paid", icon: "✅", color: "var(--tertiary)" },
  { key: "clients", label: "Clients", href: "/clients", icon: "👥", color: "var(--primary)" },
  { key: "activePolicies", label: "Active policies", href: "/policies", icon: "📄", color: "var(--secondary)" }
];

export function DashboardWidgets({ stats }: DashboardWidgetsProps) {
  return (
    <>
      <div className="dashboard-stats">
        {cards.map((card, i) => (
          <Link
            key={card.key}
            href={card.href}
            className="stat-card"
            style={{ animationDelay: `${i * 0.1}s`, borderLeftColor: card.color }}
          >
            <span className="stat-header">
              <span className="stat-icon" aria-hidden="true">{card.icon}</span>
              <span className="stat-label">{card.label}</span>
            </span>
            <span className="stat-value" style={{ color: card.color }}>{stats[card.key]}</span>
          </Link>
        ))}
      </div>

      <div className="quick-actions">
        <Link href="/clients/new" className="quick-action-chip">
          <span aria-hidden="true">➕</span> Add Client
        </Link>
        <Link href="/payments" className="quick-action-chip">
          <span aria-hidden="true">💳</span> Record Payment
        </Link>
        <Link href="/policies" className="quick-action-chip">
          <span aria-hidden="true">📋</span> View All Policies
        </Link>
      </div>
    </>
  );
}
