"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useCallback } from "react";
import { useToast } from "@/components/toast-context";
import { OpenQuestions } from "@/features/messages/open-questions";
import { ChatVersion } from "@/features/messages/use-message-states";
import { useMessagePulse } from "@/features/messages/use-message-pulse";
import type { OpenQuestion } from "@/lib/messages/own-message.server";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

type AppShellProps = {
  children: ReactNode;
  /** Messages in the agent's own WhatsApp that still need an answer. */
  openQuestions?: OpenQuestion[];
};

const navLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/clients", label: "Clients" },
  { href: "/policies", label: "Policies" },
  { href: "/payments", label: "Payments" },
  { href: "/messages", label: "Messages" },
  { href: "/insurance-types", label: "Insurance Types" },
  { href: "/settings", label: "Settings" },
];

export function AppShell({ children, openQuestions = [] }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { addToast } = useToast();
  const { unread, chat } = useMessagePulse();

  function isActive(href: string) {
    if (href === "/dashboard") return pathname === "/dashboard";
    return pathname.startsWith(href);
  }

  const handleSignOut = useCallback(async () => {
    const supabase = createBrowserSupabaseClient();
    // Only this browser. Without the scope it would also sign the agent out on the phone.
    const { error } = await supabase.auth.signOut({ scope: "local" });

    if (error) {
      // The session is still active, so do not pretend otherwise.
      addToast("Could not sign you out. Check your connection and try again.", "error");
      return;
    }

    router.push("/login");
    router.refresh();
  }, [router, addToast]);

  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <Link className="app-brand" href="/dashboard">
          PolicyDesk
        </Link>
        <span className="app-brand-sub">Agency Management</span>

        <nav aria-label="Main navigation">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={isActive(link.href) ? "active" : ""}
            >
              {link.label}
              {link.href === "/messages" && unread > 0 && (
                <span className="count">
                  {unread}<span className="visually-hidden"> unread</span>
                </span>
              )}
            </Link>
          ))}
        </nav>

        <div className="sidebar-actions">
          <button className="logout" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </aside>
      <main className="app-main">
        <OpenQuestions questions={openQuestions} />
        <ChatVersion value={chat}>{children}</ChatVersion>
      </main>
    </div>
  );
}
