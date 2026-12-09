"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  getAssessmentHistory,
  getErrorMessage,
} from "@/lib/api";
import type { AssessmentHistoryItem } from "@/lib/api";

function AssessmentSharing({ assessmentId }: { assessmentId: string }) {
  const [clinicians, setClinicians] = useState<{ id: string; name: string }[]>([]);
  const [selected, setSelected] = useState("");
  const [shared, setShared] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch("/api/v1/appointments", { cache: "no-store" }).then((r) => r.json()),
      fetch(`/api/v1/assessments/${assessmentId}/shares`, { cache: "no-store" }).then((r) => r.json()),
    ]).then(([appointments, shares]) => {
      if (!active) return;
      const linked = new Map<string, string>();
      for (const appointment of appointments.data ?? []) if (["accepted", "completed"].includes(appointment.status)) linked.set(appointment.clinicianId, appointment.otherPartyName);
      setClinicians([...linked].map(([id, name]) => ({ id, name })));
      setShared((shares.data ?? []).map((item: { clinicianId: string }) => item.clinicianId));
    }).catch(() => setMessage("Sharing options could not be loaded."));
    return () => { active = false; };
  }, [assessmentId]);
  async function update(grant: boolean) {
    if (!selected) return;
    const response = await fetch(`/api/v1/assessments/${assessmentId}/shares`, { method: grant ? "POST" : "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ clinicianId: selected }) });
    const body = await response.json();
    if (!response.ok) { setMessage(body.message ?? "Sharing permission could not be updated."); return; }
    setShared((current) => grant ? [...new Set([...current, selected])] : current.filter((id) => id !== selected));
    setMessage(grant ? "Report shared with the selected clinician." : "Report access revoked.");
  }
  if (!clinicians.length) return <div className="assessment-sharing assessment-sharing-unavailable"><span aria-hidden="true">🔒</span><p>An accepted appointment is required before you can share this report with a clinician.</p></div>;
  const selectedClinician = clinicians.find((clinician) => clinician.id === selected);
  const isShared = Boolean(selected && shared.includes(selected));
  return <div className="assessment-sharing">
    <div className="assessment-sharing-heading"><span aria-hidden="true">↗</span><div><strong>Share with your care team</strong><p>Only the clinician you select can view this report. You can revoke access at any time.</p></div></div>
    <div className="assessment-sharing-controls">
      <label>Connected clinician<select value={selected} onChange={(event) => setSelected(event.target.value)}><option value="">Choose a clinician</option>{clinicians.map((clinician) => <option value={clinician.id} key={clinician.id}>{clinician.name}</option>)}</select></label>
      {selected ? <div className={`assessment-share-state${isShared ? " is-shared" : ""}`}><span aria-hidden="true">{isShared ? "✓" : "•"}</span>{isShared ? `Shared with ${selectedClinician?.name ?? "clinician"}` : "Private · not shared"}</div> : null}
      {selected ? isShared ? <button className="assessment-share-button assessment-share-revoke" type="button" onClick={() => void update(false)}>Revoke access</button> : <button className="assessment-share-button" type="button" onClick={() => void update(true)}>Share report</button> : null}
    </div>
    {message ? <p className="assessment-share-message" role="status">{message}</p> : null}
  </div>;
}

function statusLabel(status: AssessmentHistoryItem["status"]): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "processing":
      return "Processing";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
  }
}

export function PatientAssessmentHistory() {
  const [assessments, setAssessments] = useState<AssessmentHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState<"all" | "urgent" | "routine">("all");

  const filteredAssessments = useMemo(() => assessments.filter((assessment) => {
    const matchesSearch = `${assessment.primarySymptom} ${assessment.status} ${assessment.urgency ?? ""}`.toLowerCase().includes(search.trim().toLowerCase());
    const matchesFilter = historyFilter === "all" || (historyFilter === "urgent"
      ? assessment.urgency === "urgent" || assessment.urgency === "emergency"
      : assessment.urgency === "routine");
    return matchesSearch && matchesFilter;
  }), [assessments, historyFilter, search]);
  const completedCount = assessments.filter((assessment) => assessment.status === "completed").length;
  const urgentCount = assessments.filter((assessment) => assessment.urgency === "urgent" || assessment.urgency === "emergency").length;
  const latestAssessment = assessments[0];

  useEffect(() => {
    const controller = new AbortController();
    let disposed = false;

    async function loadHistory() {
      setLoading(true);
      setError("");
      try {
        const history = await getAssessmentHistory(controller.signal);
        if (!disposed) {
          setAssessments(history);
        }
      } catch (requestError) {
        if (!disposed) {
          setError(getErrorMessage(requestError));
        }
      } finally {
        if (!disposed) {
          setLoading(false);
        }
      }
    }

    void loadHistory();
    return () => {
      disposed = true;
      controller.abort();
    };
  }, [retry]);

  return (
    <div className="stitch-page-stack patient-history-page">
      <section className="stitch-page-intro">
        <div>
          <p className="stitch-kicker">Your care journey</p>
          <h2>Diagnosis History</h2>
          <p className="stitch-body">
            Browse your saved symptom assessments and open any report for its
            full details.
          </p>
        </div>
        <Link
          className="stitch-button stitch-button-primary"
          href="/assessments/new"
        >
          Start an assessment
        </Link>
      </section>

      <section className="patient-history-summary" aria-label="Assessment summary">
        <article><span className="patient-history-summary-icon">▣</span><div><small>Total assessments</small><strong>{assessments.length}</strong></div></article>
        <article><span className="patient-history-summary-icon history-summary-lime">✓</span><div><small>Reports ready</small><strong>{completedCount}</strong></div></article>
        <article className="history-summary-latest"><span className="patient-history-summary-icon">◷</span><div><small>Latest assessment</small><strong>{latestAssessment ? new Date(latestAssessment.createdAt).toLocaleDateString() : "Not yet"}</strong></div><Link href="/assessments/new">New assessment →</Link></article>
      </section>

      {loading ? (
        <section className="stitch-card assessment-loading" role="status">
          <span className="stitch-spinner" aria-hidden="true" />
          <p>Loading your assessment history…</p>
        </section>
      ) : null}

      {error ? (
        <section className="stitch-card">
          <h3>We couldn’t load your assessment history</h3>
          <p className="patient-inline-error" role="alert">
            {error}
          </p>
          <button
            className="stitch-button stitch-button-outline"
            onClick={() => setRetry((current) => current + 1)}
            type="button"
          >
            Try again
          </button>
        </section>
      ) : null}

      {!loading && !error && assessments.length === 0 ? (
        <section className="stitch-card assessment-history-empty">
          <span
            className="quick-action-icon quick-action-icon-lavender"
            aria-hidden="true"
          >
            ◷
          </span>
          <h3>No assessments yet</h3>
          <p className="stitch-body">
            Assessments you submit will appear here.
          </p>
          <Link
            className="stitch-button stitch-button-primary"
            href="/assessments/new"
          >
            Start a symptom assessment
          </Link>
        </section>
      ) : null}

      {!loading && !error && assessments.length > 0 ? (
        <>
        <section className="patient-history-toolbar" aria-label="Filter assessment history">
          <div className="patient-history-filters" role="tablist" aria-label="Assessment urgency">
            {([{ id: "all", label: `All (${assessments.length})` }, { id: "urgent", label: `Needs attention (${urgentCount})` }, { id: "routine", label: "Routine" }] as const).map((filter) => <button aria-selected={historyFilter === filter.id} className={historyFilter === filter.id ? "is-active" : ""} key={filter.id} onClick={() => setHistoryFilter(filter.id)} role="tab" type="button">{filter.label}</button>)}
          </div>
          <label className="patient-history-search"><span aria-hidden="true">⌕</span><span className="sr-only">Search past assessments</span><input onChange={(event) => setSearch(event.target.value)} placeholder="Search symptoms or status…" type="search" value={search} /></label>
        </section>
        <section aria-label="Previous assessments" className="assessment-history-list">
          {filteredAssessments.map((assessment) => (
            <article className="stitch-card assessment-history-item" key={assessment.assessmentId}>
              <Link className="assessment-history-item-main" href={`/assessments/${encodeURIComponent(assessment.assessmentId)}`}>
                <span className="assessment-history-icon" aria-hidden="true">✚</span>
                <span className="assessment-history-copy">
                <p className="stitch-kicker">
                  {new Date(assessment.createdAt).toLocaleString()}
                </p>
                <h3>{assessment.primarySymptom}</h3>
                <p className="stitch-caption">
                  Severity {assessment.severity}/10
                  {assessment.completedAt
                    ? ` · Completed ${new Date(assessment.completedAt).toLocaleString()}`
                    : ""}
                </p>
                </span>
              </Link>
              <div className="assessment-history-item-actions">
              <div className="assessment-history-item-meta">
                <span
                  className={`stitch-status stitch-status-${assessment.status}`}
                >
                  {statusLabel(assessment.status)}
                </span>
                {assessment.urgency ? (
                  <span
                    className={`stitch-status urgency-${assessment.urgency}`}
                  >
                    {assessment.urgency} urgency
                  </span>
                ) : null}
                {assessment.hasClinicianReview ? (
                  <span className="assessment-clinician-review-badge">Clinician review available</span>
                ) : null}
                <span className="assessment-history-open" aria-hidden="true">
                  View report →
                </span>
              </div>
              </div>
              {assessment.status === "completed" ? <AssessmentSharing assessmentId={assessment.assessmentId} /> : null}
            </article>
          ))}
          {filteredAssessments.length === 0 ? <div className="patient-history-no-results"><strong>No matching assessments</strong><p>Try another search or choose a different filter.</p></div> : null}
        </section>
        </>
      ) : null}
    </div>
  );
}
