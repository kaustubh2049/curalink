"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";

import type { CurrentUser } from "@/lib/api";

export type PatientNavigationPage =
  | "dashboard"
  | "assessment"
  | "diagnosis-history"
  | "medicine-analyzer"
  | "find-doctors"
  | "appointments"
  | "medical-records"
  | "messages"
  | "support"
  | "profile"
  | "settings";

const navigationItems: {
  key: PatientNavigationPage;
  label: string;
  href: string;
  icon: string;
}[] = [
  { key: "dashboard", label: "Dashboard", href: "/", icon: "▦" },
  {
    key: "assessment",
    label: "Symptom Assessment",
    href: "/assessments/new",
    icon: "✚",
  },
  {
    key: "diagnosis-history",
    label: "Diagnosis History",
    href: "/patient/diagnosis-history",
    icon: "◷",
  },
  {
    key: "medicine-analyzer",
    label: "Medicine Analyzer",
    href: "/patient/medicine-analyzer",
    icon: "⚕",
  },
  {
    key: "find-doctors",
    label: "Find Doctors",
    href: "/patient/find-doctors",
    icon: "⌕",
  },
  {
    key: "appointments",
    label: "Appointments",
    href: "/patient/appointments",
    icon: "▣",
  },
  {
    key: "medical-records",
    label: "Medical Records",
    href: "/patient/medical-records",
    icon: "▤",
  },
  {
    key: "messages",
    label: "Messages",
    href: "/patient/messages",
    icon: "▱",
  },
  {
    key: "support",
    label: "Support",
    href: "/patient/support",
    icon: "?",
  },
];

const mobileItems = navigationItems.filter((item) =>
  ["dashboard", "assessment", "find-doctors", "medical-records", "messages"].includes(
    item.key,
  ),
);

function NavigationLink({
  item,
  activePage,
  onNavigate,
}: {
  item: (typeof navigationItems)[number];
  activePage: PatientNavigationPage;
  onNavigate?: () => void;
}) {
  const active = item.key === activePage;
  return (
    <Link
      aria-current={active ? "page" : undefined}
      className={`patient-nav-link${active ? " patient-nav-link-active" : ""}`}
      href={item.href}
      onClick={onNavigate}
    >
      <span className="patient-nav-icon" aria-hidden="true">
        {item.icon}
      </span>
      <span>{item.label}</span>
    </Link>
  );
}

function PatientNavigation({
  activePage,
  onNavigate,
}: {
  activePage: PatientNavigationPage;
  onNavigate?: () => void;
}) {
  return (
    <>
      <nav className="patient-sidebar-nav" aria-label="Patient navigation">
        {navigationItems.map((item) => (
          <NavigationLink
            activePage={activePage}
            item={item}
            key={item.key}
            onNavigate={onNavigate}
          />
        ))}
      </nav>
      <nav
        className="patient-sidebar-secondary"
        aria-label="Profile and settings"
      >
        <NavigationLink
          activePage={activePage}
          item={{
            key: "profile",
            label: "Profile",
            href: "/patient/profile",
            icon: "♙",
          }}
          onNavigate={onNavigate}
        />
        <NavigationLink
          activePage={activePage}
          item={{
            key: "settings",
            label: "Settings",
            href: "/patient/settings",
            icon: "⚙",
          }}
          onNavigate={onNavigate}
        />
      </nav>
    </>
  );
}

function Initials({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
  return <span>{initials || "C"}</span>;
}

export function PatientAppShell({
  user,
  image,
  activePage,
  pageTitle,
  onSignOut,
  signingOut,
  authError,
  children,
}: {
  user: CurrentUser;
  image?: string;
  activePage: PatientNavigationPage;
  pageTitle: string;
  onSignOut: () => void;
  signingOut: boolean;
  authError?: string;
  children: ReactNode;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const locale =
    user.profile?.type === "patient" ? user.profile.locale : undefined;

  return (
    <div className="patient-app-shell">
      <aside className="patient-sidebar">
        <div className="patient-sidebar-top">
          <Link className="patient-brand" href="/" aria-label="CuraLink dashboard">
            <span className="patient-brand-mark" aria-hidden="true">
              ✚
            </span>
            <span>CuraLink</span>
          </Link>
          <PatientNavigation activePage={activePage} />
        </div>
        <button
          className="patient-signout"
          disabled={signingOut}
          onClick={onSignOut}
          type="button"
        >
          <span aria-hidden="true">↪</span>
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </aside>

      <div className="patient-main-column">
        <header className="patient-topbar">
          <div className="patient-topbar-title">
            <button
              aria-expanded={mobileMenuOpen}
              aria-label="Open patient navigation"
              className="patient-menu-button"
              onClick={() => setMobileMenuOpen(true)}
              type="button"
            >
              ☰
            </button>
            <h1>{pageTitle}</h1>
          </div>
          <div className="patient-topbar-actions">
            <button
              aria-label="Notifications are not available yet"
              className="patient-notification-button"
              disabled
              title="Notifications are not available yet"
              type="button"
            >
              ♧
            </button>
            <div className="patient-account-chip">
              <span className="patient-avatar" aria-hidden="true">
                {image ? (
                  <Image
                    alt=""
                    height={36}
                    src={image}
                    unoptimized
                    width={36}
                  />
                ) : (
                  <Initials name={user.name} />
                )}
              </span>
              <span className="patient-account-copy">
                <strong>{user.name}</strong>
                <span>
                  Patient{locale ? ` · ${locale.split("-")[0].toUpperCase()}` : ""}
                </span>
              </span>
            </div>
          </div>
        </header>

        {authError ? (
          <div className="patient-shell-alert" role="alert">
            {authError}
          </div>
        ) : null}
        <main className="patient-main-content">{children}</main>

        <nav className="patient-mobile-nav" aria-label="Mobile navigation">
          {mobileItems.map((item) => (
            <NavigationLink
              activePage={activePage}
              item={item}
              key={item.key}
            />
          ))}
        </nav>
      </div>

      {mobileMenuOpen ? (
        <div
          className="patient-drawer-backdrop"
          onClick={() => setMobileMenuOpen(false)}
        >
          <section
            aria-label="Patient navigation menu"
            aria-modal="true"
            className="patient-drawer"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="patient-drawer-heading">
              <Link className="patient-brand" href="/">
                <span className="patient-brand-mark" aria-hidden="true">
                  ✚
                </span>
                <span>CuraLink</span>
              </Link>
              <button
                aria-label="Close navigation menu"
                className="patient-menu-button"
                onClick={() => setMobileMenuOpen(false)}
                type="button"
              >
                ×
              </button>
            </div>
            <PatientNavigation
              activePage={activePage}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </section>
        </div>
      ) : null}
    </div>
  );
}
