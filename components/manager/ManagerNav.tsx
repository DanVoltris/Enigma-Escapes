"use client";

import { useEffect, useState } from "react";
import Link from "@/components/IntentLink";
import { usePathname } from "next/navigation";
import type { Permission } from "@/lib/permissions";

// The portal's navigation (design B1, 2026-12): a light grey sidebar on a
// computer or iPad in landscape, grouped by what the work is; on a phone it
// folds into a Menu button that slides the same sidebar over the page.
//
// `need` is the permission a tab requires; tabs without one are open to any
// signed-in staff. Hiding a tab is convenience only — the pages and APIs
// behind them re-check permission server-side.
type Tab = { href: string; label: string; need?: Permission | Permission[] };
const DASHBOARD: Tab = { href: "/manager", label: "Dashboard" };
const GROUPS: { title: string; tabs: Tab[] }[] = [
  {
    title: "Front desk",
    tabs: [
      { href: "/manager/today", label: "Today", need: "bookings.view" },
      { href: "/manager/calendar", label: "Calendar", need: "calendar" },
      { href: "/manager/bookings", label: "Bookings", need: "bookings.view" },
      { href: "/manager/requests", label: "Requests", need: "requests" },
      { href: "/manager/customers", label: "Customers", need: "customers.view" },
    ],
  },
  {
    title: "Sales",
    tabs: [
      { href: "/manager/promos", label: "Promo codes", need: "promos" },
      { href: "/manager/vouchers", label: "Gift vouchers", need: "promos" },
      { href: "/manager/marketing", label: "Marketing", need: "marketing" },
      { href: "/manager/reports", label: "Reports", need: "reports" },
    ],
  },
  {
    title: "Running the place",
    tabs: [
      { href: "/manager/experiences", label: "Experiences", need: "experiences" },
      { href: "/manager/staff", label: "Staff" },
      { href: "/manager/checklists", label: "Checklists", need: "checklists" },
      { href: "/manager/notes", label: "Notes", need: "notes" },
      { href: "/manager/settings", label: "Settings", need: ["settings", "staff"] },
      { href: "/manager/help", label: "Help" },
    ],
  },
];

export default function ManagerNav({
  permissions,
  brand,
  logoUrl,
  name,
  sub,
  canBook,
  signOut,
}: {
  permissions: Permission[];
  brand: string;
  logoUrl: string | null;
  name: string;
  sub: string;
  canBook: boolean;
  signOut: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // A tap on a link closes the phone menu; so does Escape.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  function isActive(href: string): boolean {
    if (href === "/manager") return pathname === "/manager";
    return pathname === href || pathname.startsWith(`${href}/`);
  }
  const allowed = (tab: Tab) => {
    if (!tab.need) return true;
    const needed = Array.isArray(tab.need) ? tab.need : [tab.need];
    return needed.some((n) => permissions.includes(n));
  };
  const link = (tab: Tab) => (
    // Portal links load their page when pointed at, not on sight
    // (components/IntentLink.tsx).
    <Link
      key={tab.href}
      href={tab.href}
      className={`mgr-side-link${isActive(tab.href) ? " active" : ""}`}
      aria-current={isActive(tab.href) ? "page" : undefined}
    >
      {tab.label}
    </Link>
  );
  const brandMark = (
    <Link href="/manager" className={`mgr-side-brand${logoUrl ? " has-logo" : ""}`}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- data URLs in local mode
        <img src={logoUrl} alt={brand} />
      ) : (
        brand
      )}
    </Link>
  );

  return (
    <>
      {/* Phones and narrow iPads: one slim bar. */}
      <div className="mgr-phonebar">
        {brandMark}
        <span className="mgr-phonebar-actions">
          {canBook && (
            <Link href="/manager/bookings/new" className="mgr-btn-brand">
              + Book
            </Link>
          )}
          <button type="button" className="mgr-btn-grey" onClick={() => setOpen(true)} aria-expanded={open} aria-controls="mgr-side">
            ☰ Menu
          </button>
        </span>
      </div>

      {open && <div className="mgr-side-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside id="mgr-side" className={`mgr-side${open ? " open" : ""}`} aria-label="Manager sections">
        <div className="mgr-side-head">
          {brandMark}
          <button type="button" className="mgr-side-close" onClick={() => setOpen(false)} aria-label="Close menu">
            ✕
          </button>
        </div>
        <nav className="mgr-side-nav">
          {allowed(DASHBOARD) && link(DASHBOARD)}
          {GROUPS.map((g) => {
            const tabs = g.tabs.filter(allowed);
            if (tabs.length === 0) return null;
            return (
              <div key={g.title} className="mgr-side-group">
                <span className="mgr-side-group-title">{g.title}</span>
                {tabs.map(link)}
              </div>
            );
          })}
        </nav>
        <div className="mgr-side-foot">
          <span className="who">
            <strong>{name}</strong>
            <span>{sub}</span>
          </span>
          <Link href="/manager/notifications">Notifications</Link>
          <Link href="/">View booking site →</Link>
          {signOut}
        </div>
      </aside>
    </>
  );
}
