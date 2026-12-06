"use client";

import { useCallback, useEffect, useState } from "react";

type Application = { id: string; displayName: string; email: string; qualification?: string; specialty: string; licenseType: string; licenseNumber: string; licenseJurisdiction: string; experienceYears?: number; clinicName?: string; clinicAddress?: string; verificationStatus: string };
async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init?.headers }, cache: "no-store" });
  const payload = await response.json() as { success?: boolean; data?: T; message?: string };
  if (!response.ok || !payload.success) throw new Error(payload.message ?? "The request could not be completed.");
  return payload.data as T;
}
export function VerificationWorkspace({ onSignOut, signingOut }: { onSignOut: () => void; signingOut: boolean }) {
  const [items, setItems] = useState<Application[]>([]); const [status, setStatus] = useState("pending"); const [reasons, setReasons] = useState<Record<string, string>>({}); const [registry, setRegistry] = useState<Record<string, string>>({}); const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  const load = useCallback(async () => { setLoading(true); try { setItems(await api<Application[]>(`/api/v1/admin/clinicians?status=${status}`)); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "Applications could not load."); } finally { setLoading(false); } }, [status]);
  useEffect(() => { void load(); }, [load]);
  async function decide(id: string, decision: "approved" | "rejected" | "suspended") { setError(""); try { await api(`/api/v1/admin/clinicians/${id}`, { method: "PATCH", body: JSON.stringify({ decision, ...(decision === "rejected" ? { reason: reasons[id] ?? "" } : {}), ...(registry[id] ? { registryChecked: registry[id] } : {}) }) }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Decision could not be saved."); } }
  return <div className="cl-app-shell"><aside className="cl-sidebar"><h1>CuraLink Reviewer</h1><button onClick={onSignOut} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button></aside><main className="cl-main-content"><h2>Clinician applications</h2><p>Manually verify registration details against the applicable official medical register before deciding.</p><label>Application status<select value={status} onChange={(e) => setStatus(e.target.value)}>{["pending", "approved", "rejected", "suspended"].map((s) => <option key={s}>{s}</option>)}</select></label>{error ? <p role="alert" className="portal-error">{error}</p> : null}{loading ? <p role="status">Loading applications…</p> : items.length ? items.map((a) => <article className="cl-card" key={a.id}><h3>{a.displayName}</h3><p>{a.email}</p><dl><dt>Qualification and specialization</dt><dd>{a.qualification ?? "Not provided"} · {a.specialty}</dd><dt>Registration</dt><dd>{a.licenseType} · {a.licenseNumber} · {a.licenseJurisdiction}</dd><dt>Experience</dt><dd>{a.experienceYears ?? "Not listed"}</dd><dt>Clinic</dt><dd>{a.clinicName ?? "Not provided"} · {a.clinicAddress ?? ""}</dd></dl><label>Official registry checked<input value={registry[a.id] ?? ""} onChange={(e) => setRegistry((p) => ({ ...p, [a.id]: e.target.value }))} placeholder="Registry name / URL" /></label>{status === "pending" ? <><label>Rejection reason (required for rejection)<textarea maxLength={1000} value={reasons[a.id] ?? ""} onChange={(e) => setReasons((p) => ({ ...p, [a.id]: e.target.value }))} /></label><button onClick={() => void decide(a.id, "approved")}>Approve</button><button onClick={() => void decide(a.id, "rejected")}>Reject</button><button onClick={() => void decide(a.id, "suspended")}>Suspend</button></> : null}</article>) : <p className="cl-card">No applications in this status.</p>}<ReviewerSupportInbox /></main></div>;
}

function ReviewerSupportInbox() {
  const [items, setItems] = useState<{ id: string; subject: string; message: string; status: string; response?: string }[]>([]);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const load = useCallback(async () => { try { setItems(await api("/api/v1/support")); } catch (e) { setError(e instanceof Error ? e.message : "Support inbox could not load."); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function reply(id: string) { try { await api("/api/v1/support", { method: "PATCH", body: JSON.stringify({ id, response: responses[id] ?? "", status: "resolved" }) }); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Reply could not be saved."); } }
  return <section><h2>Support inbox</h2>{error ? <p role="alert">{error}</p> : null}{items.map((item) => <article className="cl-card" key={item.id}><h3>{item.subject} · {item.status}</h3><p>{item.message}</p>{item.response ? <p>Previous response: {item.response}</p> : null}<textarea value={responses[item.id] ?? item.response ?? ""} onChange={(e) => setResponses((p) => ({ ...p, [item.id]: e.target.value }))} placeholder="Reply to this request" /><button onClick={() => void reply(item.id)}>Send response</button></article>)}</section>;
}
