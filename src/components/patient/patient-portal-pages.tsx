"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { requestJson } from "@/lib/client-request-cache";

type Availability = { weekday: number; startTime: string; endTime: string; timezone: string; slotDurationMinutes: number };
type AvailableStart = { startAt: string; endAt: string; timezone: string; durationMinutes: number };
type Doctor = { id: string; displayName: string; qualification?: string; specialty: string; clinicName?: string; clinicAddress?: string; contactPhone?: string; experienceYears?: number; bio?: string; feeMinor?: number; currency: string; consultationTypes: ("online" | "offline")[]; weeklyAvailability: Availability[] };
type AppointmentItem = { id: string; patientId: string; clinicianId: string; otherPartyName: string; type: "online" | "offline"; startAt: string; endAt: string; timezone: string; reason: string; status: string; rejectionReason?: string; proposedStartAt?: string; proposedEndAt?: string; canJoinMeeting?: boolean; meetingLinkConfigured?: boolean; appointmentEnded?: boolean; clinicAddress?: string };
type PatientRecordItem = { id: string; displayName: string; fileName: string; contentType: string; sizeBytes: number; createdAt: string; downloadUrl: string };
type SupportRequestItem = { id: string; subject: string; message: string; status: string; response?: string; createdAt: string };
type ApiEnvelope<T> = { success?: boolean; data?: T; message?: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await requestJson<ApiEnvelope<T>>(path, { ...init, headers: { "content-type": "application/json", ...init?.headers }, cache: "no-store" });
  if (!response.ok || !response.body.success || response.body.data === undefined) throw new Error(response.body.message ?? "The request could not be completed.");
  return response.body.data;
}

const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const money = (minor: number, currency: string) => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(minor / 100);

export function ClinicianDirectory() {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [specialty, setSpecialty] = useState("all");
  const [consultationFilter, setConsultationFilter] = useState<"all" | "online" | "offline">("all");
  const [sortBy, setSortBy] = useState<"name" | "experience" | "fee">("name");
  const [selected, setSelected] = useState("");
  const [date, setDate] = useState("");
  const [startAt, setStartAt] = useState("");
  const [available, setAvailable] = useState<AvailableStart[]>([]);
  const [slotLoading, setSlotLoading] = useState(false);
  const [reason, setReason] = useState("");
  const [type, setType] = useState<"online" | "offline">("online");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setDoctors(await api<Doctor[]>(`/api/v1/clinicians?q=${encodeURIComponent(search)}`)); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not load clinicians."); }
    finally { setLoading(false); }
  }, [search]);
  useEffect(() => { void load(); }, [load]);

  const specialties = useMemo(() => [...new Set(doctors.map((doctor) => doctor.specialty).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [doctors]);
  const visibleDoctors = useMemo(() => doctors
    .filter((doctor) => specialty === "all" || doctor.specialty === specialty)
    .filter((doctor) => consultationFilter === "all" || doctor.consultationTypes.includes(consultationFilter))
    .sort((a, b) => sortBy === "experience" ? (b.experienceYears ?? -1) - (a.experienceYears ?? -1) || a.displayName.localeCompare(b.displayName)
      : sortBy === "fee" ? (a.feeMinor ?? Number.MAX_SAFE_INTEGER) - (b.feeMinor ?? Number.MAX_SAFE_INTEGER) || a.displayName.localeCompare(b.displayName)
        : a.displayName.localeCompare(b.displayName)), [consultationFilter, doctors, sortBy, specialty]);
  const doctor = doctors.find((item) => item.id === selected);
  const chosenSlot = available.find((slot) => slot.startAt === startAt);
  const minDate = new Date().toLocaleDateString("en-CA");

  useEffect(() => {
    if (!doctor || !date) { setAvailable([]); setStartAt(""); return; }
    let active = true;
    setSlotLoading(true); setAvailable([]); setStartAt(""); setError("");
    void api<AvailableStart[]>(`/api/v1/clinicians/${doctor.id}/availability?date=${encodeURIComponent(date)}`)
      .then((slots) => { if (active) setAvailable(slots); })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : "Could not load appointment times."); })
      .finally(() => { if (active) setSlotLoading(false); });
    return () => { active = false; };
  }, [doctor, date]);

  async function book(event: FormEvent) {
    event.preventDefault();
    if (!doctor || !chosenSlot || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ appointmentId: string; status: string }>("/api/v1/appointments", { method: "POST", body: JSON.stringify({ clinicianId: doctor.id, type, startAt: chosenSlot.startAt, endAt: chosenSlot.endAt, timezone: chosenSlot.timezone, reason }) });
      setAvailable((slots) => slots.filter((slot) => slot.startAt !== chosenSlot.startAt));
      setNotice(`Appointment request sent (${result.status}). It will appear in your schedule while the clinician reviews it.`);
      setReason(""); setStartAt("");
    } catch (e) { setError(e instanceof Error ? e.message : "Appointment request failed."); }
    finally { setBusy(false); }
  }

  return <div className="stitch-page-stack patient-directory-page">
    <section className="patient-page-hero"><div><p className="stitch-kicker">Approved clinicians</p><h2>Find a clinician</h2><p>Browse verified profiles and request a consultation from published availability.</p></div><span className="patient-page-hero-mark" aria-hidden="true">✚</span></section>
    <section className="doctor-search-panel" aria-label="Search and filter clinicians">
      <form className="doctor-search-form" onSubmit={(event) => { event.preventDefault(); setSearch(query.trim()); }}><label><span>Search clinicians</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, specialty, or clinic" /></label><button className="patient-action-primary" type="submit">Search <span aria-hidden="true">⌕</span></button></form>
      <div className="doctor-filter-row"><label>Specialty<select value={specialty} onChange={(event) => setSpecialty(event.target.value)}><option value="all">All specialties</option>{specialties.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><label>Consultation<select value={consultationFilter} onChange={(event) => setConsultationFilter(event.target.value as typeof consultationFilter)}><option value="all">All types</option><option value="online">Online</option><option value="offline">At clinic</option></select></label><label>Sort by<select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}><option value="name">Name</option><option value="experience">Experience</option><option value="fee">Consultation fee</option></select></label></div>
      {!loading ? <p className="doctor-result-summary">{visibleDoctors.length} approved clinician{visibleDoctors.length === 1 ? "" : "s"} · verified profiles</p> : null}
    </section>
    {error ? <div className="patient-feature-error" role="alert"><span>{error}</span><button type="button" onClick={() => void load()}>Try again</button></div> : null}
    {notice ? <div className="patient-feature-success" role="status"><p>{notice}</p><Link href="/patient/appointments">View appointments →</Link></div> : null}
    {loading ? <div className="patient-feature-loading" role="status">Loading approved clinicians…</div> : visibleDoctors.length ? <section className="doctor-card-grid" aria-label="Approved clinicians">{visibleDoctors.map((item) => <article className="doctor-profile-card" key={item.id}>
      <div className="doctor-profile-top"><span className="doctor-profile-avatar" aria-hidden="true">{item.displayName.trim().slice(0, 1).toUpperCase() || "D"}</span><div className="doctor-profile-identity"><span className="doctor-verified-badge"><span aria-hidden="true">✓</span> Verified clinician</span><h3>{item.displayName}</h3><p>{item.qualification ? `${item.qualification} · ` : ""}{item.specialty}</p></div></div>
      <div className="doctor-profile-facts"><span><small>Experience</small><strong>{item.experienceYears === undefined ? "Not listed" : `${item.experienceYears} years`}</strong></span><span><small>Consultation fee</small><strong>{item.feeMinor === undefined ? "Not listed" : money(item.feeMinor, item.currency)}</strong></span><span><small>Formats</small><strong>{item.consultationTypes.map((format) => format === "online" ? "Online" : "Clinic").join(" · ") || "Not listed"}</strong></span></div>
      <div className="doctor-profile-clinic"><strong>{item.clinicName || "Clinic details not provided"}</strong>{item.clinicAddress ? <span>{item.clinicAddress}</span> : null}</div>
      {item.bio ? <details className="doctor-profile-details"><summary>View clinician details</summary><p>{item.bio}</p>{item.contactPhone ? <p>Clinic contact: {item.contactPhone}</p> : null}</details> : item.contactPhone ? <p className="doctor-clinic-contact">Clinic contact: {item.contactPhone}</p> : null}
      <details className="doctor-availability"><summary>Published weekly availability</summary>{item.weeklyAvailability.length ? item.weeklyAvailability.map((slot) => <p key={`${slot.weekday}-${slot.startTime}`}>{weekdayNames[slot.weekday]} · {slot.startTime}–{slot.endTime} · {slot.timezone} · {slot.slotDurationMinutes} min</p>) : <p>No appointment times published yet.</p>}</details>
      <button className="patient-action-primary doctor-book-button" disabled={!item.weeklyAvailability.length} onClick={() => { setSelected(selected === item.id ? "" : item.id); setDate(""); setStartAt(""); setType(item.consultationTypes[0] ?? "offline"); setError(""); }} type="button">{!item.weeklyAvailability.length ? "Availability not published" : selected === item.id ? "Close booking" : "Choose an appointment time"}<span aria-hidden="true">{selected === item.id ? "−" : "→"}</span></button>
      {selected === item.id ? <form className="doctor-booking-form" onSubmit={(event) => void book(event)}><h4>Request a consultation</h4><label>Consultation type<select value={type} onChange={(event) => setType(event.target.value as "online" | "offline")}>{item.consultationTypes.map((option) => <option key={option} value={option}>{option === "online" ? "Online consultation" : "At the clinic"}</option>)}</select></label><label>Date<input type="date" min={minDate} required value={date} onChange={(event) => setDate(event.target.value)} /></label><label>Available time{slotLoading ? <span role="status">Checking available times…</span> : <select required value={startAt} onChange={(event) => setStartAt(event.target.value)} disabled={!date || !available.length}><option value="">{!date ? "Choose a date first" : available.length ? "Select a time" : "No times available"}</option>{available.map((slot) => <option key={slot.startAt} value={slot.startAt}>{new Date(slot.startAt).toLocaleTimeString([], { timeZone: slot.timezone, hour: "numeric", minute: "2-digit" })} · {slot.durationMinutes} min</option>)}</select>}</label>{date && !slotLoading && !available.length ? <p className="stitch-caption">No open times on this date. Try another day.</p> : null}<label>Reason for consultation<textarea minLength={3} maxLength={2000} required value={reason} onChange={(event) => setReason(event.target.value)} placeholder="What would you like to discuss?" /></label><p className="stitch-caption">A request stays pending until the clinician accepts it.</p><button className="patient-action-primary" disabled={busy || !chosenSlot} type="submit">{busy ? "Sending request…" : "Send appointment request"}</button></form> : null}
    </article>)}</section> : <section className="patient-feature-empty"><span aria-hidden="true">⌕</span><h3>{doctors.length ? "No clinicians match those filters" : "No approved clinicians are listed yet"}</h3><p>{doctors.length ? "Change the specialty or consultation filters and try again." : "Approved profiles will appear here when they are available."}</p>{doctors.length ? <button className="patient-action-secondary" onClick={() => { setSpecialty("all"); setConsultationFilter("all"); setQuery(""); setSearch(""); }} type="button">Clear filters</button> : null}</section>}
  </div>;
}

export function PatientAppointments() {
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [items, setItems] = useState<AppointmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<"upcoming" | "past" | "cancelled">("upcoming");
  const [shares, setShares] = useState<Record<string, { profile: boolean; records: boolean }>>({});

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [appointments, shareData] = await Promise.all([
        api<AppointmentItem[]>("/api/v1/appointments"),
        api<{ clinicianId: string; profileShared: boolean; recordsShared: boolean }[]>("/api/v1/patient/shares"),
      ]);
      setItems(appointments);
      setShares(Object.fromEntries(shareData.map((share) => [share.clinicianId, { profile: share.profileShared, records: share.recordsShared }])));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load appointments."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    const boundaries = items.flatMap((item) => item.status === "accepted" && item.meetingLinkConfigured ? [new Date(item.startAt).getTime(), new Date(item.endAt).getTime()] : []).filter((time) => time > clockNow);
    const next = boundaries.length ? Math.min(...boundaries) : clockNow + 60_000;
    const timer = window.setTimeout(() => setClockNow(Date.now()), Math.max(0, next - clockNow + 25));
    return () => window.clearTimeout(timer);
  }, [clockNow, items]);

  const getGroup = (appointment: AppointmentItem) => {
    if (["cancelled", "rejected"].includes(appointment.status)) return "cancelled";
    if (appointment.status === "completed" || appointment.status === "accepted" && new Date(appointment.endAt).getTime() <= clockNow) return "past";
    return "upcoming";
  };
  const sorted = useMemo(() => [...items].sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()), [items]);
  const grouped = sorted.reduce((result, item) => { result[getGroup(item)].push(item); return result; }, { upcoming: [] as AppointmentItem[], past: [] as AppointmentItem[], cancelled: [] as AppointmentItem[] });
  const nextConsultation = grouped.upcoming.find((item) => item.status === "accepted") ?? grouped.upcoming[0];
  const visibleAppointments = grouped[view].filter((item) => view !== "upcoming" || item.id !== nextConsultation?.id);

  async function action(id: string, actionName: string) {
    setError("");
    try { await api(`/api/v1/appointments/${id}`, { method: "PATCH", body: JSON.stringify({ action: actionName }) }); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Appointment update failed."); }
  }
  async function setShare(clinicianId: string, kind: "profile" | "records", checked: boolean) {
    setError("");
    try {
      await api("/api/v1/patient/shares", { method: "POST", body: JSON.stringify({ clinicianId, [kind === "profile" ? "shareProfile" : "shareRecords"]: checked }) });
      setShares((current) => ({ ...current, [clinicianId]: { profile: current[clinicianId]?.profile ?? false, records: current[clinicianId]?.records ?? false, [kind]: checked } }));
    } catch (e) { setError(e instanceof Error ? e.message : "Sharing preference could not be saved."); }
  }

  const tabs = [{ id: "upcoming", label: "Upcoming", count: grouped.upcoming.length }, { id: "past", label: "Past", count: grouped.past.length }, { id: "cancelled", label: "Cancelled", count: grouped.cancelled.length }] as const;
  return <div className="stitch-page-stack patient-appointments-page">
    <section className="patient-page-hero"><div><p className="stitch-kicker">Your care schedule</p><h2>Appointments</h2><p>View requests and manage confirmed consultations with your care team.</p></div><Link className="patient-action-primary" href="/patient/find-doctors">Book a consultation <span aria-hidden="true">→</span></Link></section>
    {error ? <div className="patient-feature-error" role="alert"><span>{error}</span><button onClick={() => void refresh()} type="button">Try again</button></div> : null}
    <section className="appointment-toolbar"><div className="appointment-view-tabs" role="tablist" aria-label="Filter appointments">{tabs.map((tab) => <button aria-selected={view === tab.id} className={view === tab.id ? "is-active" : ""} key={tab.id} onClick={() => setView(tab.id)} role="tab" type="button">{tab.label}<span>{tab.count}</span></button>)}</div><p>Appointment times are shown in each clinician’s time zone.</p></section>
    {loading ? <div className="patient-feature-loading" role="status">Loading your appointments…</div> : <>
      {view === "upcoming" && nextConsultation ? <section className="appointment-next-card"><div className="appointment-next-label"><span aria-hidden="true">◷</span>Next consultation</div><div className="appointment-next-content"><div className="appointment-date-tile"><strong>{new Date(nextConsultation.startAt).toLocaleDateString([], { timeZone: nextConsultation.timezone, day: "2-digit" })}</strong><span>{new Date(nextConsultation.startAt).toLocaleDateString([], { timeZone: nextConsultation.timezone, month: "short" })}</span></div><div className="appointment-next-copy"><span className={`appointment-status-pill status-${nextConsultation.status}`}>{nextConsultation.status.replaceAll("_", " ")}</span><h3>{nextConsultation.otherPartyName}</h3><p>{new Date(nextConsultation.startAt).toLocaleString([], { timeZone: nextConsultation.timezone, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })} · {nextConsultation.timezone}</p><p>{nextConsultation.type === "online" ? "Online consultation" : "At the clinic"} · {nextConsultation.reason}</p></div><div className="appointment-next-actions">{nextConsultation.canJoinMeeting ? <a className="patient-action-primary" href={`/api/v1/appointments/${nextConsultation.id}/meeting`} rel="noreferrer" target="_blank">Join meeting ↗</a> : nextConsultation.status === "accepted" && nextConsultation.meetingLinkConfigured && new Date(nextConsultation.startAt).getTime() > clockNow ? <span className="stitch-caption">Meeting link available at appointment time</span> : <span className="stitch-caption">{nextConsultation.status === "pending" ? "Awaiting clinician confirmation" : "Appointment details"}</span>}<Link href={`/patient/messages?appointmentId=${nextConsultation.id}`}>Open conversation →</Link></div></div></section> : null}
      <section className="appointment-list-card"><div className="appointment-list-heading"><div><p className="stitch-kicker">{view === "upcoming" ? "Scheduled consultations" : view === "past" ? "Visit history" : "Cancelled requests"}</p><h3>{view === "upcoming" ? "Your appointments" : view === "past" ? "Past appointments" : "Cancelled appointments"}</h3></div><span>{grouped[view].length} total</span></div>
        {visibleAppointments.length ? <div className="appointment-list">{visibleAppointments.map((appointment) => <article className="appointment-row" key={appointment.id}><div className="appointment-row-date"><strong>{new Date(appointment.startAt).toLocaleDateString([], { timeZone: appointment.timezone, day: "2-digit" })}</strong><span>{new Date(appointment.startAt).toLocaleDateString([], { timeZone: appointment.timezone, month: "short" })}</span></div><div className="appointment-row-main"><div className="appointment-row-title"><h4>{appointment.otherPartyName}</h4><span className={`appointment-status-pill status-${appointment.status}`}>{appointment.appointmentEnded || appointment.status === "accepted" && new Date(appointment.endAt).getTime() <= clockNow ? "Ended" : appointment.status.replaceAll("_", " ")}</span></div><p>{new Date(appointment.startAt).toLocaleString([], { timeZone: appointment.timezone, weekday: "short", hour: "numeric", minute: "2-digit" })} · {appointment.timezone} · {appointment.type === "online" ? "Online" : "At clinic"}</p><p className="appointment-reason">{appointment.reason}</p>{appointment.status === "rejected" && appointment.rejectionReason ? <p className="appointment-rejection">Reason: {appointment.rejectionReason}</p> : null}{appointment.status === "reschedule_requested" && appointment.proposedStartAt ? <p className="appointment-reschedule-proposal">New time proposed: {new Date(appointment.proposedStartAt).toLocaleString([], { timeZone: appointment.timezone })} <button onClick={() => void action(appointment.id, "accept_reschedule")} type="button">Accept new time</button></p> : null}{appointment.type === "offline" && appointment.clinicAddress ? <p>Clinic: {appointment.clinicAddress}</p> : null}</div><div className="appointment-row-actions">{appointment.canJoinMeeting ? <a className="patient-action-primary" href={`/api/v1/appointments/${appointment.id}/meeting`} rel="noreferrer" target="_blank">Join meeting</a> : null}{["pending", "accepted", "reschedule_requested"].includes(appointment.status) ? <button className="patient-action-secondary" onClick={() => void action(appointment.id, "cancel")} type="button">Cancel</button> : null}{["accepted", "completed"].includes(appointment.status) ? <Link href={`/patient/messages?appointmentId=${appointment.id}`}>Message clinician</Link> : null}</div>{["accepted", "completed"].includes(appointment.status) ? <div className="appointment-sharing-controls"><label><input checked={Boolean(shares[appointment.clinicianId]?.profile)} onChange={(event) => void setShare(appointment.clinicianId, "profile", event.target.checked)} type="checkbox" /> Share profile</label><label><input checked={Boolean(shares[appointment.clinicianId]?.records)} onChange={(event) => void setShare(appointment.clinicianId, "records", event.target.checked)} type="checkbox" /> Share medical records</label></div> : null}</article>)}</div> : <div className="appointment-empty-state"><span aria-hidden="true">{view === "cancelled" ? "↶" : "▦"}</span><strong>{view === "upcoming" ? "No upcoming appointments" : view === "past" ? "No past appointments" : "No cancelled appointments"}</strong><p>{view === "upcoming" ? "Find an approved clinician to request a consultation." : "Appointments in this section will appear here."}</p>{view === "upcoming" ? <Link className="patient-action-primary" href="/patient/find-doctors">Find a clinician</Link> : null}</div>}
      </section>
    </>}
  </div>;
}

export function PatientMedicalRecords() {
  const [items, setItems] = useState<PatientRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [name, setName] = useState("");
  const [filter, setFilter] = useState<"all" | "pdf" | "image">("all");
  const [shares, setShares] = useState<{ clinicianId: string; name: string; recordsShared: boolean }[]>([]);
  const [shareBusy, setShareBusy] = useState("");

  const refresh = useCallback(async () => {
    try {
      const records = await api<PatientRecordItem[]>("/api/v1/patient/records");
      setItems(records);
    } catch (e) { setError(e instanceof Error ? e.message : "Medical records could not load."); }
    finally { setLoading(false); }
  }, []);
  const loadSharing = useCallback(async () => {
    try {
      const [appointments, sharesData] = await Promise.all([
        api<AppointmentItem[]>("/api/v1/appointments"),
        api<{ clinicianId: string; recordsShared: boolean }[]>("/api/v1/patient/shares"),
      ]);
      const names = new Map<string, string>();
      appointments.filter((appointment) => ["accepted", "completed"].includes(appointment.status)).forEach((appointment) => names.set(appointment.clinicianId, appointment.otherPartyName));
      setShares(sharesData.filter((share) => names.has(share.clinicianId)).map((share) => ({ clinicianId: share.clinicianId, name: names.get(share.clinicianId)!, recordsShared: share.recordsShared })));
    } catch { setShares([]); }
  }, []);
  useEffect(() => { void refresh(); void loadSharing(); }, [loadSharing, refresh]);

  const visibleItems = useMemo(() => items.filter((item) => filter === "all" || (filter === "pdf" ? item.contentType === "application/pdf" : item.contentType.startsWith("image/"))), [filter, items]);
  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true); setError(""); setNotice("");
    const body = new FormData(); body.set("file", file); body.set("displayName", name.trim());
    try {
      const response = await fetch("/api/v1/patient/records", { method: "POST", body, cache: "no-store" });
      const result = await response.json() as { success?: boolean; message?: string };
      if (!response.ok || !result.success) throw new Error(result.message ?? "The record could not be saved.");
      setName(""); setFile(null); setFileInputKey((value) => value + 1); setNotice("Your document was uploaded to CuraLink’s local record storage."); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "The record could not be uploaded."); }
    finally { setBusy(false); }
  }
  async function remove(id: string) {
    setError("");
    try { await api(`/api/v1/records/${id}`, { method: "DELETE" }); setNotice("The document was deleted."); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "The record could not be deleted."); }
  }
  async function shareRecords(clinicianId: string, recordsShared: boolean) {
    setShareBusy(clinicianId); setError("");
    try {
      await api("/api/v1/patient/shares", { method: "POST", body: JSON.stringify({ clinicianId, shareRecords: !recordsShared }) });
      setShares((current) => current.map((share) => share.clinicianId === clinicianId ? { ...share, recordsShared: !recordsShared } : share));
      setNotice(!recordsShared ? "Medical records are now shared with this clinician." : "Medical record access was revoked.");
    } catch (e) { setError(e instanceof Error ? e.message : "Sharing permission could not be updated."); }
    finally { setShareBusy(""); }
  }

  const tabs = [{ id: "all", label: "All files", count: items.length }, { id: "pdf", label: "PDF documents", count: items.filter((item) => item.contentType === "application/pdf").length }, { id: "image", label: "Images", count: items.filter((item) => item.contentType.startsWith("image/")).length }] as const;
  return <div className="stitch-page-stack patient-records-page">
    <section className="patient-page-hero"><div><p className="stitch-kicker">Private health files</p><h2>Medical records</h2><p>Your uploaded documents are private unless you explicitly share them with a connected clinician.</p></div><span className="patient-page-hero-mark" aria-hidden="true">▤</span></section>
    {error ? <div className="patient-feature-error" role="alert"><span>{error}</span><button type="button" onClick={() => { void refresh(); void loadSharing(); }}>Try again</button></div> : null}{notice ? <div className="patient-feature-success" role="status">{notice}</div> : null}
    <section className="record-filter-toolbar" aria-label="Filter documents"><div className="record-filter-tabs" role="tablist" aria-label="Document type">{tabs.map((tab) => <button aria-selected={filter === tab.id} className={filter === tab.id ? "is-active" : ""} key={tab.id} onClick={() => setFilter(tab.id)} role="tab" type="button">{tab.label}<span>{tab.count}</span></button>)}</div><p>{items.length} {items.length === 1 ? "document" : "documents"} saved</p></section>
    <div className="medical-records-layout">
      <section className="records-list-card"><div className="records-list-heading"><div><p className="stitch-kicker">Your files</p><h3>Saved health documents</h3></div><span>Stored privately</span></div>
        {loading ? <div className="patient-feature-loading" role="status">Loading your records…</div> : visibleItems.length ? <div className="medical-record-list">{visibleItems.map((record) => <article className="medical-record-row" key={record.id}><span className={`medical-record-icon ${record.contentType.startsWith("image/") ? "record-icon-image" : "record-icon-pdf"}`} aria-hidden="true">{record.contentType.startsWith("image/") ? "▧" : "▤"}</span><div className="medical-record-copy"><h4>{record.displayName}</h4><p>{record.fileName}</p><small>{record.contentType === "application/pdf" ? "PDF document" : "Image document"} · {(record.sizeBytes / 1024 / 1024).toFixed(2)} MB · {new Date(record.createdAt).toLocaleDateString()}</small></div><a className="patient-action-secondary" href={record.downloadUrl} download>Download</a><button aria-label={`Delete ${record.displayName}`} className="record-delete-button" onClick={() => void remove(record.id)} type="button">Delete</button></article>)}</div> : <div className="patient-feature-empty"><span aria-hidden="true">▤</span><h3>{items.length ? "No documents in this filter" : "No medical records yet"}</h3><p>{items.length ? "Choose another file type to see your saved documents." : "Upload a lab report, prescription, or other health document to keep it with your profile."}</p></div>}
      </section>
      <aside className="records-sidebar">
        <form className="record-upload-card" onSubmit={(event) => void upload(event)}><div className="record-upload-heading"><span aria-hidden="true">↑</span><div><p className="stitch-kicker">Add a document</p><h3>Upload a record</h3></div></div><p>PDF, JPEG, or PNG · up to 15 MB</p><label>Record name<input maxLength={120} minLength={2} onChange={(event) => setName(event.target.value)} placeholder="For example, Blood test — June" required value={name} /></label><label>Choose file<input accept="application/pdf,image/jpeg,image/png" key={fileInputKey} onChange={(event) => setFile(event.target.files?.[0] ?? null)} required type="file" /></label><button className="patient-action-primary" disabled={busy || !file} type="submit">{busy ? "Uploading…" : "Upload record"}<span aria-hidden="true">↑</span></button></form>
        <section className="record-sharing-card"><div className="record-upload-heading"><span aria-hidden="true">⌑</span><div><p className="stitch-kicker">Your choice</p><h3>Clinician sharing</h3></div></div><p>Only connected clinicians you approve can access your uploaded files. You can change access at any time.</p>{shares.length ? <div className="record-share-list">{shares.map((share) => <article key={share.clinicianId}><div><strong>{share.name}</strong><span className={share.recordsShared ? "is-shared" : "is-private"}>{share.recordsShared ? "Access shared" : "Private"}</span></div><button disabled={shareBusy === share.clinicianId} onClick={() => void shareRecords(share.clinicianId, share.recordsShared)} type="button">{shareBusy === share.clinicianId ? "Saving…" : share.recordsShared ? "Revoke access" : "Share records"}</button></article>)}</div> : <div className="record-share-empty">Sharing becomes available after a clinician accepts an appointment.</div>}</section>
      </aside>
    </div>
  </div>;
}

export function PatientSupport() {
  const [items, setItems] = useState<SupportRequestItem[]>([]);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    try { setItems(await api<SupportRequestItem[]>("/api/v1/support")); }
    catch (e) { setError(e instanceof Error ? e.message : "Support requests could not load."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  async function submit(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      await api("/api/v1/support", { method: "POST", body: JSON.stringify({ subject, message }) });
      setSubject(""); setMessage(""); setNotice("Your support request was sent."); await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Support request could not be sent."); }
    finally { setSaving(false); }
  }

  return <div className="stitch-page-stack patient-support-page">
    <section className="patient-page-hero"><div><p className="stitch-kicker">We’re here to help</p><h2>Support</h2><p>Find guidance for your CuraLink account or send a request to the support team.</p></div><span className="patient-page-hero-mark" aria-hidden="true">?</span></section>
    <section className="support-emergency-banner"><span aria-hidden="true">!</span><div><strong>For a medical emergency, call 112 or 108 now.</strong><p>CuraLink Support can help with account, booking, and technical questions; it cannot provide urgent medical care.</p></div></section>
    <section className="support-topic-grid" aria-label="Common help topics"><Link href="/patient/diagnosis-history"><span aria-hidden="true">✚</span><div><strong>Symptom assessments</strong><p>Find saved reports in Diagnosis History.</p></div><b aria-hidden="true">→</b></Link><Link href="/patient/appointments"><span aria-hidden="true">▦</span><div><strong>Appointments</strong><p>Review appointment requests and confirmed visits.</p></div><b aria-hidden="true">→</b></Link><Link href="/patient/medical-records"><span aria-hidden="true">▤</span><div><strong>Medical records</strong><p>Manage your uploaded health documents and sharing.</p></div><b aria-hidden="true">→</b></Link><Link href="/patient/messages"><span aria-hidden="true">▰</span><div><strong>Messages</strong><p>Contact your clinician after an appointment is accepted.</p></div><b aria-hidden="true">→</b></Link></section>
    {error ? <div className="patient-feature-error" role="alert"><span>{error}</span><button onClick={() => void refresh()} type="button">Try again</button></div> : null}{notice ? <div className="patient-feature-success" role="status">{notice}</div> : null}
    <div className="support-content-grid">
      <section className="support-faq-card"><div className="support-section-heading"><div><p className="stitch-kicker">Helpful answers</p><h3>Frequently asked questions</h3></div><span aria-hidden="true">?</span></div><details><summary>Where can I find an assessment I already submitted?</summary><p>Open Diagnosis History to see the saved assessment and open a completed report.</p></details><details><summary>When can I message a clinician?</summary><p>Messages are available after the clinician accepts an appointment. Open Messages to view the conversation.</p></details><details><summary>Who can see my uploaded records?</summary><p>Your records are private unless you explicitly share them with a clinician connected through an accepted appointment. You can revoke access from Medical Records.</p></details><details><summary>Can CuraLink Support assess urgent symptoms?</summary><p>No. Support handles CuraLink account and service questions. For an urgent medical concern, contact emergency services or a healthcare professional.</p></details></section>
      <form className="support-request-card" onSubmit={(event) => void submit(event)}><div className="support-section-heading"><div><p className="stitch-kicker">Contact the team</p><h3>Send a support request</h3></div><span aria-hidden="true">↗</span></div><p>Include the details the team needs to understand your question. Do not include passwords or payment credentials.</p><label>Subject<input maxLength={160} minLength={3} onChange={(event) => setSubject(event.target.value)} placeholder="Briefly describe what you need help with" required value={subject} /></label><label>Details<textarea maxLength={4000} minLength={5} onChange={(event) => setMessage(event.target.value)} placeholder="Tell us what happened and what help you need" required rows={5} value={message} /></label><button className="patient-action-primary" disabled={saving} type="submit">{saving ? "Sending request…" : "Send support request"}<span aria-hidden="true">→</span></button></form>
    </div>
    <section className="support-requests-card"><div className="support-section-heading"><div><p className="stitch-kicker">Your account</p><h3>Recent support requests</h3></div><span>{items.length}</span></div>{loading ? <p role="status">Loading your requests…</p> : items.length ? <div className="support-request-list">{items.map((item) => <article key={item.id}><div><strong>{item.subject}</strong><p>{item.message}</p>{item.response ? <p className="support-response"><strong>Support response:</strong> {item.response}</p> : null}</div><span className={`support-status support-status-${item.status.replaceAll("_", "-")}`}>{item.status.replaceAll("_", " ")}</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString()}</time></article>)}</div> : <p className="support-no-requests">Your submitted support requests and replies will appear here.</p>}</section>
  </div>;
}
