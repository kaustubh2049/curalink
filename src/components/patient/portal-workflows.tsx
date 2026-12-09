"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { requestJson } from "@/lib/client-request-cache";
import { MessagingPanel } from "@/components/messaging/messaging-panel";
import { useCurrentUser } from "@/app/providers";
import { updateAiProcessingConsent, getErrorMessage } from "@/lib/api";
import { AiProcessingConsentPanel } from "@/components/assessments/ai-processing-consent-panel";

type Notice = { id: string; kind: string; title: string; detail: string; href: string; read: boolean; createdAt: string };
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await requestJson<{ success?: boolean; data?: T; message?: string }>(path, { ...init, headers: { "content-type": "application/json", ...init?.headers }, cache: "no-store" });
  const body = res.body;
  if (!res.ok || !body.success) throw new Error(body.message ?? "The request could not be completed.");
  return body.data as T;
}
export { ClinicianDirectory } from "@/components/patient/patient-portal-pages";

export { PatientAppointments, PatientMedicalRecords } from "@/components/patient/patient-portal-pages";

export function PatientMessages() { return <MessagingPanel heading="Messages with clinicians" searchable />; }

export function PatientNotifications({ variant = "patient" }: { variant?: "patient" | "clinician" }) {
  const [items, setItems] = useState<Notice[]>([]);
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"all" | "unread">("all");
  const [updating, setUpdating] = useState<string | null>(null);
  const roleLabel = variant === "clinician" ? "Clinic activity" : "Your updates";

  const refresh = useCallback(async () => {
    setError("");
    try {
      const data = await api<{ items: Notice[]; unreadCount: number }>("/api/v1/notifications");
      setItems(data.items);
      setCount(data.unreadCount);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function mark(id?: string) {
    const key = id ?? "all";
    setUpdating(key);
    setError("");
    try {
      await api("/api/v1/notifications", { method: "PATCH", body: JSON.stringify(id ? { id } : { all: true }) });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update notifications.");
    } finally {
      setUpdating(null);
    }
  }

  const visible = items.filter((item) => view === "all" || !item.read);
  const iconFor = (kind: string) => ({
    appointment: "▦",
    appointment_reminder: "◷",
    message: "▰",
    assessment: "✚",
    verification: "✓",
  })[kind] ?? "♧";
  const actionLabel = (item: Notice) => {
    if (item.href.includes("assessment")) return variant === "clinician" ? "Review" : "View report";
    if (item.href.includes("message")) return "Open messages";
    if (item.href.includes("appointment")) return "View appointment";
    if (item.href.includes("support")) return "View response";
    return "Open";
  };

  return (
    <div className={`stitch-page-stack notifications-stitch notifications-${variant}`}>
      <section className="notifications-heading">
        <div><p className="stitch-kicker">{roleLabel}</p><h2>Notifications</h2><p>{count ? `${count} unread notification${count === 1 ? "" : "s"}` : "You’re all caught up"}</p></div>
        <button className="notification-mark-all" disabled={count === 0 || updating !== null} onClick={() => void mark()} type="button">{updating === "all" ? "Marking…" : "Mark all as read"}</button>
      </section>

      <div className="notification-controls">
        <div className="notification-filter" role="tablist" aria-label="Filter notifications">
          <button aria-selected={view === "all"} className={view === "all" ? "is-active" : ""} onClick={() => setView("all")} role="tab" type="button">All <span>{items.length}</span></button>
          <button aria-selected={view === "unread"} className={view === "unread" ? "is-active" : ""} onClick={() => setView("unread")} role="tab" type="button">Unread <span>{count}</span></button>
        </div>
        <span className="notification-list-caption">Recent activity, newest first</span>
      </div>

      {error ? <div className="notification-error" role="alert"><span>{error}</span><button onClick={() => void refresh()} type="button">Try again</button></div> : null}
      {loading ? <div className="notification-list" aria-label="Loading notifications" aria-live="polite"><div className="notification-loading-row" /><div className="notification-loading-row" /><div className="notification-loading-row" /></div> : visible.length ? (
        <section className="notification-list" aria-label={`${view === "unread" ? "Unread" : "All"} notifications`}>
          {visible.map((item) => (
            <article className={`notification-row${item.read ? " is-read" : " is-unread"}`} key={item.id}>
              <span className={`notification-kind-icon kind-${item.kind}`} aria-hidden="true">{iconFor(item.kind)}</span>
              <div className="notification-row-content">
                <div className="notification-row-title"><h3>{item.title}</h3>{!item.read ? <span className="notification-unread-label"><i aria-hidden="true" />Unread</span> : null}</div>
                <p>{item.detail}</p>
                <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</time>
              </div>
              <div className="notification-row-actions">
                {!item.read ? <button className="notification-mark-one" disabled={updating !== null} onClick={() => void mark(item.id)} type="button">{updating === item.id ? "Saving…" : "Mark read"}</button> : <span className="notification-read-label">Read</span>}
                <Link className="notification-open-link" href={item.href}>{actionLabel(item)} <span aria-hidden="true">→</span></Link>
              </div>
            </article>
          ))}
        </section>
      ) : (
        <section className="notification-empty-state">
          <span className="notification-empty-icon" aria-hidden="true">♧</span>
          <h3>{view === "unread" ? "No unread notifications" : "You’re all caught up"}</h3>
          <p>{view === "unread" ? "New updates will appear here when there’s something for you." : "Appointments, messages and other updates will appear in this list."}</p>
          {view === "unread" ? <button onClick={() => setView("all")} type="button">View all notifications</button> : null}
        </section>
      )}
    </div>
  );
}

export { PatientSupport } from "@/components/patient/patient-portal-pages";

export function PatientSettings() {
  const { currentUser, updateCurrentUser, refreshCurrentUser } = useCurrentUser();
  const [pending, setPending] = useState(false); const [error, setError] = useState("");
  if (!currentUser || currentUser.role !== "patient" || currentUser.profile?.type !== "patient") return <p role="status">Loading patient settings…</p>;
  async function consent(accepted: boolean) {
    setPending(true); setError("");
    try { const state = await updateAiProcessingConsent(accepted); updateCurrentUser((user) => ({ ...user, aiProcessingConsent: state })); await refreshCurrentUser(); }
    catch (e) { setError(getErrorMessage(e)); }
    finally { setPending(false); }
  }
  return <div className="stitch-page-stack"><section className="stitch-page-intro"><div><h2>Settings</h2><p className="stitch-body">Manage your CuraLink profile and privacy choices.</p></div></section><section className="stitch-card"><h3>Patient profile</h3><p>Language: {currentUser.profile.locale ?? "Not set"} · Region: {currentUser.profile.region ?? "Not set"}</p><Link className="stitch-button stitch-button-outline" href="/patient/profile">Edit profile and medical context</Link></section><AiProcessingConsentPanel consent={currentUser.aiProcessingConsent} pending={pending} error={error} onChange={(value) => void consent(value)} /></div>;
}
