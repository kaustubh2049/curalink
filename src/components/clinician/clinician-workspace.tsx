"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";

import type { CurrentUser } from "@/lib/api";

type ClinicianSection =
  | "dashboard"
  | "patients"
  | "patient-profile"
  | "assessment-reviews"
  | "messages"
  | "medical-records"
  | "notifications"
  | "appointments"
  | "profile"
  | "settings";

const navigation: { id: ClinicianSection; label: string; icon: string }[] = [
  { id: "dashboard", label: "Dashboard", icon: "▦" },
  { id: "patients", label: "My Patients", icon: "♧" },
  { id: "assessment-reviews", label: "Assessment Reviews", icon: "✓" },
  { id: "appointments", label: "Appointments", icon: "▣" },
  { id: "messages", label: "Messages", icon: "▱" },
  { id: "medical-records", label: "Medical Records", icon: "▤" },
  { id: "profile", label: "My Profile", icon: "♙" },
];

const patients = [
  { name: "Aarav Sharma", id: "PT-4092", age: 32, gender: "Male", assessment: "Dec 5, 2026", consultation: "Nov 12, 2026", status: "Needs Review", initials: "AS", color: "lavender" },
  { name: "Priya Deshpande", id: "PT-4118", age: 41, gender: "Female", assessment: "Dec 5, 2026", consultation: "Oct 28, 2026", status: "Urgent Review", initials: "PD", color: "coral" },
  { name: "Kabir Malhotra", id: "PT-3984", age: 56, gender: "Male", assessment: "Dec 4, 2026", consultation: "Nov 19, 2026", status: "Active Follow-Up", initials: "KM", color: "cyan" },
  { name: "Neha Verma", id: "PT-3871", age: 29, gender: "Female", assessment: "Nov 29, 2026", consultation: "Nov 25, 2026", status: "Stable", initials: "NV", color: "lime" },
  { name: "Vikram Joshi", id: "PT-3710", age: 48, gender: "Male", assessment: "Nov 21, 2026", consultation: "Dec 4, 2026", status: "Stable", initials: "VJ", color: "blue" },
];

const appointments = [
  { time: "09:00 AM", name: "Aarav Sharma", type: "Video follow-up", status: "Confirmed" },
  { time: "10:30 AM", name: "Priya Deshpande", type: "Cardiology review", status: "Confirmed" },
  { time: "11:15 AM", name: "Neha Verma", type: "Routine consultation", status: "Checked in" },
  { time: "02:00 PM", name: "Ritu Kapoor", type: "Initial consultation", status: "Upcoming" },
];

const reviews = [
  { name: "Aarav Sharma", id: "PT-4092", date: "Dec 5, 2026", symptoms: "Persistent dry cough & evening fever", priority: "Moderate" },
  { name: "Priya Deshpande", id: "PT-4118", date: "Dec 5, 2026", symptoms: "Episodic palpitations & lightheadedness", priority: "Urgent" },
  { name: "Kabir Malhotra", id: "PT-3984", date: "Dec 4, 2026", symptoms: "Morning joint stiffness & mild fatigue", priority: "Routine" },
  { name: "Ritu Kapoor", id: "PT-3652", date: "Dec 4, 2026", symptoms: "Recurring headache and nausea", priority: "Moderate" },
];

const records = [
  { patient: "Aarav Sharma", title: "Complete Blood Count (CBC)", type: "Lab Report", date: "Nov 24, 2026", format: "PDF" },
  { patient: "Priya Deshpande", title: "ECG Report", type: "Diagnostic", date: "Nov 20, 2026", format: "PDF" },
  { patient: "Kabir Malhotra", title: "Lipid Profile", type: "Lab Report", date: "Nov 18, 2026", format: "PDF" },
  { patient: "Neha Verma", title: "Prescription", type: "Prescription", date: "Nov 15, 2026", format: "PDF" },
];

const conversations = [
  { name: "Aarav Sharma", preview: "Thank you, doctor. I'll follow the advice.", time: "10:24 AM", initials: "AS", unread: true },
  { name: "Priya Deshpande", preview: "I have attached my latest report.", time: "Yesterday", initials: "PD", unread: true },
  { name: "Kabir Malhotra", preview: "The stiffness is getting better.", time: "Yesterday", initials: "KM", unread: false },
  { name: "Neha Verma", preview: "See you at the appointment.", time: "Dec 3", initials: "NV", unread: false },
];

const notifications = [
  { title: "New assessment needs your review", detail: "Aarav Sharma submitted a symptom assessment.", time: "10 minutes ago", icon: "✓", color: "yellow" },
  { title: "Appointment confirmed", detail: "Priya Deshpande confirmed her appointment for today at 10:30 AM.", time: "1 hour ago", icon: "▣", color: "cyan" },
  { title: "New message from a patient", detail: "Aarav Sharma sent you a message.", time: "2 hours ago", icon: "▱", color: "coral" },
  { title: "Medical record uploaded", detail: "Kabir Malhotra added a new lab report.", time: "Yesterday", icon: "▤", color: "lavender" },
];

const sectionTitles: Record<ClinicianSection, string> = {
  dashboard: "Dashboard",
  patients: "My Patients",
  "patient-profile": "Patient Profile",
  "assessment-reviews": "Assessment Reviews",
  messages: "Messages",
  "medical-records": "Medical Records",
  notifications: "Notifications",
  appointments: "Appointments",
  profile: "My Profile",
  settings: "Settings",
};

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function Avatar({ name, tone = "lavender" }: { name: string; tone?: string }) {
  return <span className={`cl-avatar cl-tone-${tone}`} aria-hidden="true">{initials(name)}</span>;
}

function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: string }) {
  return <span className={`cl-badge cl-badge-${tone}`}>{children}</span>;
}

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`cl-card ${className}`}>{children}</section>;
}

function PageIntro({ eyebrow, title, description, children }: { eyebrow?: string; title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="cl-page-intro">
      <div>
        {eyebrow ? <p className="cl-eyebrow">{eyebrow}</p> : null}
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
      {children ? <div className="cl-intro-actions">{children}</div> : null}
    </div>
  );
}

function ClinicianNavigation({ active, onNavigate }: { active: ClinicianSection; onNavigate?: () => void }) {
  return (
    <nav className="cl-nav" aria-label="Clinician navigation">
      {navigation.map((item) => (
        <Link
          aria-current={active === item.id ? "page" : undefined}
          className={`cl-nav-link${active === item.id ? " cl-nav-active" : ""}`}
          href={`/clinician/${item.id}`}
          key={item.id}
          onClick={onNavigate}
        >
          <span aria-hidden="true">{item.icon}</span>
          <span>{item.label}</span>
          {item.id === "assessment-reviews" ? <Badge tone="warning">4</Badge> : null}
          {item.id === "messages" ? <Badge tone="coral">3</Badge> : null}
        </Link>
      ))}
    </nav>
  );
}

export function ClinicianWorkspace({
  user,
  activeSection,
  onSignOut,
  signingOut,
}: {
  user: CurrentUser;
  activeSection: ClinicianSection;
  onSignOut: () => void;
  signingOut: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Statuses");
  const [selectedConversation, setSelectedConversation] = useState(0);
  const [message, setMessage] = useState("");
  const [sentMessage, setSentMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedRecord, setSelectedRecord] = useState(0);
  const [reviewTab, setReviewTab] = useState("Pending");
  const [readAll, setReadAll] = useState(false);
  const [profileName, setProfileName] = useState(
    user.profile?.type === "clinician" ? user.profile.displayName : user.name,
  );
  const [profileBio, setProfileBio] = useState(
    user.profile?.type === "clinician"
      ? user.profile.bio ??
        "Dr. Ananya Sharma is an experienced internal medicine specialist focused on patient-centered care."
      : "Dr. Ananya Sharma is an experienced internal medicine specialist focused on patient-centered care.",
  );
  const [appointmentFilter, setAppointmentFilter] = useState("Today");

  const doctorName = profileName || user.name;
  const filteredPatients = patients.filter((patient) => {
    const matchesQuery = `${patient.name} ${patient.id}`.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "All Statuses" || patient.status === statusFilter;
    return matchesQuery && matchesStatus;
  });

  function showPrototypeNotice(text: string) {
    setNotice(`${text} This preview is not connected to a backend.`);
  }

  function renderDashboard() {
    return (
      <div className="cl-stack">
        <section className="cl-card cl-welcome">
          <div>
            <p className="cl-eyebrow">Clinician workspace</p>
            <h2>Good morning, {doctorName}</h2>
            <p>Here&apos;s an overview of your clinical activity.</p>
          </div>
          <div className="cl-actions">
            <Link className="cl-button cl-button-primary" href="/clinician/assessment-reviews">Review Assessments</Link>
            <Link className="cl-button cl-button-lime" href="/clinician/patients">View Patients</Link>
            <Link className="cl-button" href="/clinician/appointments">View Appointments</Link>
            <Link className="cl-button" href="/clinician/messages">Open Messages</Link>
          </div>
        </section>

        <section className="cl-stat-grid" aria-label="Clinical activity summary">
          {[
            ["Total Patients", "148", "♧", "lavender"],
            ["Pending Reviews", "4", "◷", "yellow"],
            ["Today's Visits", "7", "▣", "cyan"],
            ["Completed (Wk)", "29", "✓", "lime"],
          ].map(([label, value, icon, tone]) => (
            <article className={`cl-stat cl-tone-bg-${tone}`} key={label}>
              <div><p>{label}</p><strong>{value}</strong></div>
              <span aria-hidden="true">{icon}</span>
            </article>
          ))}
        </section>

        <Card className="cl-table-card">
          <div className="cl-card-heading"><h3>Pending Assessment Reviews</h3><Link href="/clinician/assessment-reviews">View all (4) →</Link></div>
          <div className="cl-table-wrap">
            <table className="cl-table">
              <thead><tr><th>Patient</th><th>Date</th><th>Reported symptoms</th><th>AI status</th><th>Priority</th><th /></tr></thead>
              <tbody>{reviews.slice(0, 3).map((review) => (
                <tr key={review.id}>
                  <td><strong>{review.name}</strong><small>{review.id}</small></td>
                  <td>{review.date}</td><td>{review.symptoms}</td>
                  <td><Badge tone="blue">Summary Ready</Badge></td>
                  <td><Badge tone={review.priority === "Urgent" ? "coral" : review.priority === "Moderate" ? "warning" : "good"}>{review.priority}</Badge></td>
                  <td><Link className="cl-button cl-button-small cl-button-lime" href="/clinician/assessment-reviews">View report</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Card>

        <div className="cl-two-col">
          <Card>
            <div className="cl-card-heading"><h3>Today&apos;s Appointments</h3><Link href="/clinician/appointments">View schedule →</Link></div>
            <div className="cl-list">{appointments.slice(0, 3).map((appointment) => (
              <Link className="cl-list-row" href="/clinician/appointments" key={appointment.time}>
                <time>{appointment.time}</time><span><strong>{appointment.name}</strong><small>{appointment.type}</small></span><Badge tone="good">{appointment.status}</Badge>
              </Link>
            ))}</div>
          </Card>
          <Card>
            <div className="cl-card-heading"><h3>Weekly Activity</h3><span className="cl-muted">This week</span></div>
            <div className="cl-chart" aria-label="Weekly activity: 18, 24, 16, 29, 22, 32, 12">
              {[18, 24, 16, 29, 22, 32, 12].map((height, index) => <div key={index}><span style={{ height: `${height * 3}px` }} /><small>{["M", "T", "W", "T", "F", "S", "S"][index]}</small></div>)}
            </div>
            <p className="cl-caption">Assessments and consultations completed this week.</p>
          </Card>
        </div>
        <Card>
          <div className="cl-card-heading"><h3>Recent Patient Activity</h3><Link href="/clinician/patients">All patients →</Link></div>
          <div className="cl-list">
            <div className="cl-list-row"><Avatar name="Aarav Sharma" /><span><strong>Aarav Sharma</strong><small>Submitted a symptom assessment</small></span><time>10 min ago</time></div>
            <div className="cl-list-row"><Avatar name="Priya Deshpande" tone="coral" /><span><strong>Priya Deshpande</strong><small>Confirmed today&apos;s appointment</small></span><time>1 hr ago</time></div>
          </div>
        </Card>
      </div>
    );
  }

  function renderPatients() {
    return (
      <div className="cl-stack">
        <PageIntro title="My Patients" description="Review patient profiles and recent clinical activity." />
        <Card>
          <div className="cl-filter-grid">
            <label className="cl-search"><span className="cl-sr-only">Search patients</span><span aria-hidden="true">⌕</span><input onChange={(event) => setSearch(event.target.value)} placeholder="Search by patient name or ID…" value={search} /></label>
            <label><span className="cl-sr-only">Filter by patient status</span><select onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}><option>All Statuses</option><option>Needs Review</option><option>Urgent Review</option><option>Active Follow-Up</option><option>Stable</option></select></label>
            <label><span className="cl-sr-only">Filter by activity period</span><select defaultValue="Last 30 Days"><option>Last 30 Days</option><option>Last 7 Days</option><option>Today</option></select></label>
            <button className="cl-button cl-button-lime" onClick={() => showPrototypeNotice("Patient list filtered.")} type="button">Filter</button>
          </div>
          <p className="cl-caption cl-filter-summary">Showing {filteredPatients.length} of 148 sample patients · Select a profile to view details</p>
        </Card>
        <Card className="cl-table-card">
          <div className="cl-table-wrap">
            <table className="cl-table">
              <thead><tr><th>Patient name</th><th>Patient ID</th><th>Age / Gender</th><th>Last assessment</th><th>Last consultation</th><th>Status</th><th /></tr></thead>
              <tbody>{filteredPatients.map((patient) => (
                <tr key={patient.id}>
                  <td><span className="cl-patient-cell"><Avatar name={patient.name} tone={patient.color} /><strong>{patient.name}</strong></span></td>
                  <td>{patient.id}</td><td>{patient.age} · {patient.gender}</td><td>{patient.assessment}</td><td>{patient.consultation}</td>
                  <td><Badge tone={patient.status.includes("Urgent") ? "coral" : patient.status === "Stable" ? "good" : patient.status === "Needs Review" ? "warning" : "cyan"}>{patient.status}</Badge></td>
                  <td><Link className="cl-button cl-button-small cl-button-primary" href="/clinician/patient-profile">View profile</Link></td>
                </tr>
              ))}</tbody>
            </table>
            {filteredPatients.length === 0 ? <p className="cl-empty">No sample patients match these filters.</p> : null}
          </div>
          <div className="cl-table-footer"><span>Page 1 of 30</span><div><button className="cl-button cl-button-small" disabled type="button">Previous</button><button className="cl-button cl-button-small cl-button-primary" type="button">1</button><button className="cl-button cl-button-small" onClick={() => showPrototypeNotice("Pagination")} type="button">2</button><button className="cl-button cl-button-small" onClick={() => showPrototypeNotice("Pagination")} type="button">Next</button></div></div>
        </Card>
      </div>
    );
  }

  function renderPatientProfile() {
    return (
      <div className="cl-stack">
        <section className="cl-card cl-patient-banner">
          <Avatar name="Aarav Sharma" />
          <div className="cl-patient-overview"><div className="cl-inline"><h2>Aarav Sharma</h2><Badge tone="cyan">PT-4092</Badge><Badge tone="warning">Needs Review</Badge></div><p>32 yrs · Male · Blood Group O+ · Registered Jan 14, 2026</p><p className="cl-caption">Authorized contact: +91 98765 43210 · aarav.sharma@curalink.demo</p></div>
          <div className="cl-actions"><Link className="cl-button cl-button-lime" href="/clinician/assessment-reviews">Review latest assessment</Link><Link className="cl-button" href="/clinician/messages">Message patient</Link></div>
        </section>
        <div className="cl-two-col cl-profile-grid">
          <div className="cl-stack">
            <Card><h3>Personal &amp; Clinical Summary</h3><div className="cl-summary-grid"><div><small>Known allergies</small><strong>None reported</strong></div><div><small>Preferred language</small><strong>English</strong></div></div><h4>Medical History</h4><ul><li>Seasonal allergic rhinitis (managed)</li><li>No history of hypertension or diabetes</li></ul><h4>Current Medications</h4><ul><li>Paracetamol 650 mg (as needed for fever)</li><li>Saline nasal spray (twice daily)</li></ul></Card>
            <Card><div className="cl-card-heading"><h3>Medical Records</h3><Link href="/clinician/medical-records">All files →</Link></div><button className="cl-document-row" onClick={() => { setSelectedRecord(0); showPrototypeNotice("Record preview opened."); }} type="button"><span><strong>Complete Blood Count (CBC)</strong><small>Nov 24, 2026 · PDF</small></span><span>Open →</span></button></Card>
          </div>
          <div className="cl-stack">
            <Card><h3>Previous Symptom Assessments</h3><div className="cl-list"><div className="cl-history-item"><div className="cl-inline cl-between"><small>Dec 5, 2026 · ASM-8841</small><Badge tone="warning">Pending review</Badge></div><strong>Persistent dry cough &amp; mild evening fever (3 days)</strong><Link href="/clinician/assessment-reviews">Open assessment report →</Link></div><div className="cl-history-item"><div className="cl-inline cl-between"><small>Nov 12, 2026 · ASM-8510</small><Badge tone="good">Reviewed</Badge></div><strong>Seasonal sinus pressure &amp; morning congestion</strong><p>Clinician note: Advised hydration and saline rinse; resolved.</p></div></div></Card>
            <Card><h3>Consultation History</h3><div className="cl-list">{appointments.slice(0, 2).map((appointment, index) => <div className="cl-list-row" key={appointment.name}><span><strong>{index === 0 ? "Video Follow-Up (Scheduled)" : "Sinusitis Review Consultation"}</strong><small>{index === 0 ? "Dec 5, 2026 · 10:30 AM" : "Nov 12, 2026 · 11:15 AM"}</small></span><Badge tone={index === 0 ? "good" : "blue"}>{index === 0 ? "Confirmed" : "Completed"}</Badge></div>)}</div></Card>
          </div>
        </div>
      </div>
    );
  }

  function renderReviews() {
    return (
      <div className="cl-stack">
        <PageIntro title="Assessment Reviews" description="Review symptom reports and add your independent clinical evaluation." />
        <div className="cl-tabs" role="tablist" aria-label="Assessment status">{["Pending", "Reviewed", "All"].map((tab) => <button aria-selected={reviewTab === tab} className={reviewTab === tab ? "cl-tab cl-tab-active" : "cl-tab"} key={tab} onClick={() => setReviewTab(tab)} role="tab" type="button">{tab}{tab === "Pending" ? " (4)" : ""}</button>)}</div>
        <div className="cl-review-layout">
          <Card className="cl-review-queue"><div className="cl-card-heading"><h3>Assessment Queue</h3><Badge tone="warning">4 pending</Badge></div>{reviews.map((review, index) => <button className={`cl-queue-item${index === 0 ? " cl-queue-selected" : ""}`} key={review.id} onClick={() => showPrototypeNotice(`${review.name}'s review selected.`)} type="button"><span className="cl-inline cl-between"><strong>{review.name}</strong><Badge tone={review.priority === "Urgent" ? "coral" : "warning"}>{review.priority}</Badge></span><small>{review.date} · {review.id}</small><span>{review.symptoms}</span></button>)}</Card>
          <div className="cl-stack">
            <Card><div className="cl-card-heading"><h3>Aarav Sharma (32 yrs, Male)</h3><Badge tone="warning">Pending review</Badge></div><p className="cl-caption">Patient context · Blood group O+ · Known allergies: none reported</p><div className="cl-detail-block"><h4>Reported Symptoms</h4><p>Persistent dry cough and mild evening fever for the past 3 days. Symptoms are more noticeable in the evening.</p><p className="cl-caption">Onset: 3 days ago · Severity: Moderate · Fever: 38.1°C</p></div><div className="cl-detail-block"><h4>AI Preliminary Assessment Summary</h4><p>The reported symptoms may be consistent with a respiratory infection. This automated summary is informational and is not a diagnosis.</p><Badge tone="warning">Moderate priority</Badge></div><div className="cl-detail-block"><h4>Risk Information</h4><p>No emergency warning signs were reported. Consider the symptom duration and patient history in your review.</p></div></Card>
            <Card><h3>Clinician Independent Evaluation</h3><p className="cl-caption">This local preview does not save clinical notes or update patient records.</p><label className="cl-field">Clinical notes<textarea placeholder="Enter your independent evaluation…" rows={4} /></label><div className="cl-field-grid"><label className="cl-field">Assessment status<select defaultValue="Reviewed"><option>Reviewed</option><option>Needs follow-up</option><option>Escalate</option></select></label><label className="cl-field">Follow-up<select defaultValue="No follow-up"><option>No follow-up</option><option>Schedule consultation</option><option>Request more information</option></select></label></div><div className="cl-actions"><button className="cl-button cl-button-primary" onClick={() => showPrototypeNotice("Review draft saved.")} type="button">Save review draft</button><button className="cl-button cl-button-lime" onClick={() => showPrototypeNotice("Review marked complete.")} type="button">Complete review</button></div></Card>
          </div>
        </div>
      </div>
    );
  }

  function renderMessages() {
    return (
      <div className="cl-stack cl-messages-page">
        <PageIntro title="Messages" description="Patient conversations · sample content" />
        <Card className="cl-messages">
          <section className="cl-conversation-list" aria-label="Patient conversations">
            <label className="cl-search"><span aria-hidden="true">⌕</span><input placeholder="Search conversations…" onChange={(event) => setSearch(event.target.value)} value={search} /></label>
            {conversations.filter((item) => item.name.toLowerCase().includes(search.toLowerCase())).map((item, index) => <button className={`cl-conversation${selectedConversation === index ? " cl-conversation-selected" : ""}`} key={item.name} onClick={() => setSelectedConversation(index)} type="button"><Avatar name={item.name} /><span><strong>{item.name}</strong><small>{item.preview}</small></span><time>{item.time}</time>{item.unread ? <i aria-label="Unread" /> : null}</button>)}
          </section>
          <section className="cl-thread" aria-label={`Conversation with ${conversations[selectedConversation]?.name ?? "patient"}`}>
            <div className="cl-thread-header"><Avatar name={conversations[selectedConversation]?.name ?? "Patient"} /><div><strong>{conversations[selectedConversation]?.name}</strong><small>Patient · Sample conversation</small></div><Link className="cl-button cl-button-small" href="/clinician/patient-profile">View profile</Link></div>
            <div className="cl-thread-body"><p className="cl-thread-date">Today</p><div className="cl-bubble cl-bubble-in">Good morning, doctor. My cough is still there, but the fever seems lower.</div><div className="cl-bubble cl-bubble-out">Thanks for the update. Please continue to monitor your temperature and keep hydrated. We can discuss this during your follow-up.</div><div className="cl-bubble cl-bubble-in">Thank you, doctor. I&apos;ll follow the advice.</div>{sentMessage ? <div className="cl-bubble cl-bubble-out">{sentMessage}</div> : null}</div>
            <form className="cl-compose" onSubmit={(event) => { event.preventDefault(); if (!message.trim()) return; setSentMessage(message.trim()); setMessage(""); showPrototypeNotice("Message added to this preview."); }}><label className="cl-sr-only" htmlFor="clinician-message">Write a message</label><input id="clinician-message" onChange={(event) => setMessage(event.target.value)} placeholder="Write a message…" value={message} /><button className="cl-button cl-button-primary" type="submit">Send</button></form>
          </section>
        </Card>
      </div>
    );
  }

  function renderRecords() {
    return (
      <div className="cl-stack">
        <PageIntro title="Medical Records" description="Browse patient documents and preview a sample record." />
        <Card><div className="cl-filter-grid cl-record-filters"><label className="cl-search"><span aria-hidden="true">⌕</span><input onChange={(event) => setSearch(event.target.value)} placeholder="Search patient or record…" value={search} /></label><label><span className="cl-sr-only">Record type</span><select defaultValue="All record types"><option>All record types</option><option>Lab Report</option><option>Diagnostic</option><option>Prescription</option></select></label><label><span className="cl-sr-only">Date range</span><select defaultValue="All time"><option>All time</option><option>Last 30 days</option><option>Last 7 days</option></select></label><button className="cl-button cl-button-lime" onClick={() => showPrototypeNotice("Records filtered.")} type="button">Filter</button></div></Card>
        <div className="cl-record-layout">
          <Card className="cl-table-card"><div className="cl-table-wrap"><table className="cl-table"><thead><tr><th>Record</th><th>Patient</th><th>Type</th><th>Date added</th><th>Format</th><th /></tr></thead><tbody>{records.filter((record) => `${record.patient} ${record.title}`.toLowerCase().includes(search.toLowerCase())).map((record) => <tr key={record.title}><td><button className="cl-record-link" onClick={() => setSelectedRecord(records.indexOf(record))} type="button">{record.title}</button></td><td>{record.patient}</td><td>{record.type}</td><td>{record.date}</td><td><Badge tone="neutral">{record.format}</Badge></td><td><button className="cl-button cl-button-small" onClick={() => setSelectedRecord(records.indexOf(record))} type="button">Preview</button></td></tr>)}</tbody></table></div></Card>
          <Card className="cl-record-preview"><div className="cl-preview-sheet"><span className="cl-file-icon">PDF</span><p className="cl-eyebrow">Medical record preview</p><h3>{records[selectedRecord]?.title ?? "Complete Blood Count (CBC)"}</h3><p>{records[selectedRecord]?.patient ?? "Aarav Sharma"} · {records[selectedRecord]?.date ?? "Nov 24, 2026"}</p><div className="cl-preview-lines"><i /><i /><i /><i /><i /></div><p className="cl-caption">Sample document · preview only</p></div><button className="cl-button cl-button-lime" onClick={() => showPrototypeNotice("Record download")} type="button">Download record</button></Card>
        </div>
      </div>
    );
  }

  function renderNotifications() {
    return (
      <div className="cl-stack">
        <PageIntro title="Notifications" description="Updates about patient activity, appointments, and records.">
          <button className="cl-button" onClick={() => setReadAll(true)} type="button">{readAll ? "All caught up" : "Mark all as read"}</button>
        </PageIntro>
        <Card><div className="cl-card-heading"><h3>Today</h3><span className="cl-caption">{readAll ? "No unread notifications" : "5 unread"}</span></div><div className="cl-list">{notifications.slice(0, 3).map((item) => <article className={`cl-notification${readAll ? " cl-notification-read" : ""}`} key={item.title}><span className={`cl-notification-icon cl-tone-bg-${item.color}`} aria-hidden="true">{item.icon}</span><div><strong>{item.title}</strong><p>{item.detail}</p><small>{item.time}</small></div>{!readAll ? <i aria-label="Unread" /> : null}</article>)}</div></Card>
        <Card><div className="cl-card-heading"><h3>Earlier</h3><span className="cl-caption">Previous updates</span></div><div className="cl-list">{notifications.slice(3).map((item) => <article className="cl-notification cl-notification-read" key={item.title}><span className={`cl-notification-icon cl-tone-bg-${item.color}`} aria-hidden="true">{item.icon}</span><div><strong>{item.title}</strong><p>{item.detail}</p><small>{item.time}</small></div></article>)}</div></Card>
      </div>
    );
  }

  function renderAppointments() {
    const visibleAppointments = appointmentFilter === "Upcoming" ? appointments.slice(2) : appointmentFilter === "Past" ? appointments.slice(0, 1) : appointments;
    return (
      <div className="cl-stack">
        <PageIntro title="Appointments" description="Review the clinician schedule and sample appointment details.">
          <button className="cl-button cl-button-primary" onClick={() => showPrototypeNotice("New appointment")} type="button">＋ New appointment</button>
        </PageIntro>
        <div className="cl-tabs" aria-label="Appointment view">{["Today", "Upcoming", "Past"].map((tab) => <button aria-pressed={appointmentFilter === tab} className={appointmentFilter === tab ? "cl-tab cl-tab-active" : "cl-tab"} key={tab} onClick={() => setAppointmentFilter(tab)} type="button">{tab}</button>)}</div>
        <div className="cl-appointment-layout">
          <Card><div className="cl-card-heading"><h3>Dec 5, 2026 Schedule</h3><button className="cl-button cl-button-small" onClick={() => showPrototypeNotice("Date navigation")} type="button">‹ &nbsp; Today &nbsp; ›</button></div><div className="cl-list">{visibleAppointments.map((item, index) => <button className={`cl-schedule-row${index === 0 ? " cl-schedule-selected" : ""}`} key={item.time} onClick={() => showPrototypeNotice(`${item.name}'s appointment selected.`)} type="button"><time>{item.time}</time><span><strong>{item.name}</strong><small>{item.type}</small></span><Badge tone={item.status === "Confirmed" ? "good" : "blue"}>{item.status}</Badge></button>)}</div></Card>
          <Card><p className="cl-eyebrow">Appointment details</p><h3>Aarav Sharma</h3><Badge tone="good">Confirmed</Badge><dl className="cl-details"><div><dt>Date &amp; time</dt><dd>Dec 5, 2026 · 09:00 AM</dd></div><div><dt>Appointment type</dt><dd>Video follow-up</dd></div><div><dt>Patient ID</dt><dd>PT-4092</dd></div><div><dt>Reason for visit</dt><dd>Follow-up for persistent cough and fever.</dd></div></dl><div className="cl-actions cl-vertical-actions"><Link className="cl-button" href="/clinician/patient-profile">View patient profile</Link><button className="cl-button cl-button-primary" onClick={() => showPrototypeNotice("Video visit")} type="button">Join video visit</button><button className="cl-button" onClick={() => showPrototypeNotice("Reschedule")} type="button">Reschedule</button></div></Card>
        </div>
      </div>
    );
  }

  function renderProfile() {
    return (
      <div className="cl-stack">
        <PageIntro title={activeSection === "settings" ? "Settings" : "My Profile"} description="Manage your clinician profile and account preferences." />
        <Card className="cl-profile-header"><Avatar name={doctorName} tone="lime" /><div><h3>{doctorName}</h3><p>Internal Medicine · MD</p><Badge tone="good">Verified clinician</Badge></div><button className="cl-button" onClick={() => showPrototypeNotice("Profile photo change")} type="button">Change photo</button></Card>
        <div className="cl-two-col">
          <Card><h3>Professional &amp; Contact Information</h3><div className="cl-form-grid"><label className="cl-field">Display name<input onChange={(event) => setProfileName(event.target.value)} value={profileName} /></label><label className="cl-field">Specialty<input defaultValue="Internal Medicine" /></label><label className="cl-field">License number<input defaultValue="MH-MCI-284751" /></label><label className="cl-field">Years of experience<input defaultValue="12" type="number" /></label><label className="cl-field">Consultation fee<input defaultValue="₹800" /></label><label className="cl-field cl-field-wide">Biography<textarea onChange={(event) => setProfileBio(event.target.value)} rows={4} value={profileBio} /></label></div><button className="cl-button cl-button-primary" onClick={() => showPrototypeNotice("Profile changes")} type="button">Save changes</button></Card>
          <div className="cl-stack"><Card><div className="cl-card-heading"><h3>Account Settings</h3></div><label className="cl-setting-row"><span><strong>Email notifications</strong><small>Receive appointment and patient updates</small></span><input defaultChecked type="checkbox" /></label><label className="cl-setting-row"><span><strong>Message notifications</strong><small>Get notified when a patient sends a message</small></span><input defaultChecked type="checkbox" /></label><label className="cl-setting-row"><span><strong>Two-step sign-in</strong><small>Add an extra layer of account security</small></span><input type="checkbox" /></label></Card><Card><h3>Weekly Availability</h3>{["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((day, index) => <div className="cl-availability-row" key={day}><strong>{day}</strong><span>{index < 4 ? "09:00 AM – 05:00 PM" : "09:00 AM – 01:00 PM"}</span><Badge tone="good">Available</Badge></div>)}<button className="cl-button cl-button-lime" onClick={() => showPrototypeNotice("Availability changes")} type="button">Edit availability</button></Card></div>
        </div>
      </div>
    );
  }

  const pageContent: Record<ClinicianSection, () => React.ReactNode> = {
    dashboard: renderDashboard,
    patients: renderPatients,
    "patient-profile": renderPatientProfile,
    "assessment-reviews": renderReviews,
    messages: renderMessages,
    "medical-records": renderRecords,
    notifications: renderNotifications,
    appointments: renderAppointments,
    profile: renderProfile,
    settings: renderProfile,
  };

  return (
    <div className="cl-app-shell">
      <aside className="cl-sidebar">
        <div className="cl-sidebar-top">
          <Link className="cl-brand" href="/clinician/dashboard"><span aria-hidden="true">✚</span><span><strong>CuraLink</strong><small>Clinician Portal</small></span></Link>
          <ClinicianNavigation active={activeSection} />
        </div>
        <div className="cl-sidebar-bottom">
          <Link className="cl-nav-link" href="/clinician/settings"><span aria-hidden="true">⚙</span><span>Settings</span></Link>
          <button className="cl-nav-link cl-signout" disabled={signingOut} onClick={onSignOut} type="button"><span aria-hidden="true">↪</span><span>{signingOut ? "Signing out…" : "Sign out"}</span></button>
        </div>
      </aside>
      <div className="cl-main-column">
        <header className="cl-topbar">
          <div className="cl-topbar-title"><button aria-expanded={menuOpen} aria-label="Open navigation menu" className="cl-menu-button" onClick={() => setMenuOpen(true)} type="button">☰</button><h1>{sectionTitles[activeSection]}</h1></div>
          <div className="cl-topbar-actions"><Link aria-label="Notifications (5 unread)" className="cl-notification-button" href="/clinician/notifications">♧<span>5</span></Link><div className="cl-account-chip"><Avatar name={doctorName} tone="lime" /><span><strong>{doctorName}</strong><small>{user.profile?.type === "clinician" ? user.profile.specialty : "Clinician"} · Clinician</small></span></div></div>
        </header>
        <div className="cl-prototype-note" role="note">Preview UI · Sample data · Not connected to backend</div>
        {notice ? <div className="cl-inline-notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")} type="button">×</button></div> : null}
        <main className="cl-main-content">{pageContent[activeSection]()}</main>
      </div>
      {menuOpen ? <div className="cl-drawer-backdrop" onClick={() => setMenuOpen(false)}><section aria-label="Clinician navigation menu" aria-modal="true" className="cl-drawer" onClick={(event) => event.stopPropagation()} role="dialog"><div className="cl-drawer-heading"><Link className="cl-brand" href="/clinician/dashboard"><span aria-hidden="true">✚</span><span><strong>CuraLink</strong><small>Clinician Portal</small></span></Link><button aria-label="Close navigation menu" className="cl-menu-button" onClick={() => setMenuOpen(false)} type="button">×</button></div><ClinicianNavigation active={activeSection} onNavigate={() => setMenuOpen(false)} /><button className="cl-nav-link cl-signout" disabled={signingOut} onClick={onSignOut} type="button"><span aria-hidden="true">↪</span><span>{signingOut ? "Signing out…" : "Sign out"}</span></button></section></div> : null}
    </div>
  );
}
