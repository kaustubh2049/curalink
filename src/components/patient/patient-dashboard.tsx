"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { AiProcessingConsentPanel } from "@/components/assessments/ai-processing-consent-panel";
import type { CurrentUser, PatientProfile } from "@/lib/api";
import { getAssessmentHistory } from "@/lib/api";
import type { AssessmentHistoryItem } from "@/lib/api";

const quickActions = [
  {
    label: "Find Doctors",
    description: "Doctor directory",
    href: "/patient/find-doctors",
    icon: "⌕",
    color: "lavender",
  },
  {
    label: "Appointments",
    description: "Consultation bookings",
    href: "/patient/appointments",
    icon: "▣",
    color: "cyan",
  },
  {
    label: "Medical Records",
    description: "Health documents",
    href: "/patient/medical-records",
    icon: "▤",
    color: "coral",
  },
  {
    label: "Medicine Analyzer",
    description: "Medicine information",
    href: "/patient/medicine-analyzer",
    icon: "⚕",
    color: "blue",
  },
];

export function PatientDashboard({
  user,
  profile,
  activeAssessmentId,
  onEdit,
  successMessage,
  consentPending,
  consentError,
  onConsentChange,
}: {
  user: CurrentUser;
  profile: PatientProfile;
  activeAssessmentId: string | null;
  onEdit: () => void;
  successMessage: string;
  consentPending: boolean;
  consentError: string;
  onConsentChange: (accepted: boolean) => void;
}) {
  const [recentAssessments, setRecentAssessments] = useState<AssessmentHistoryItem[]>([]);
  useEffect(() => { let active = true; void getAssessmentHistory().then((data) => { if (active) setRecentAssessments(data.slice(0, 3)); }).catch(() => undefined); return () => { active = false; }; }, []);
  const allergySummary = profile.medicalContext.allergies.length
    ? profile.medicalContext.allergies.join(", ")
    : "Not provided";
  const conditionCount = profile.medicalContext.conditions.length;
  const medicationCount = profile.medicalContext.medications.length;
  const profileStatus =
    profile.completionStatus === "complete" ? "Complete" : "Incomplete";

  return (
    <div className="patient-dashboard">
      {successMessage ? (
        <p className="patient-success-message" role="status">
          {successMessage}
        </p>
      ) : null}

      <section className="dashboard-hero-grid">
        <article className="stitch-card dashboard-welcome-card">
          <div>
            <p className="stitch-kicker">Your care, in one place</p>
            <h2>Welcome, {user.name}</h2>
            <p className="stitch-body">
              Review your health profile or start a guided symptom assessment
              in your preferred language.
            </p>
          </div>
          <div className="dashboard-welcome-footer">
            <div className="profile-completion">
              <span>Profile completion</span>
              <strong>{profileStatus}</strong>
            </div>
            <button
              className="stitch-button stitch-button-primary"
              onClick={onEdit}
              type="button"
            >
              <span aria-hidden="true">▤</span>
              Edit profile
            </button>
          </div>
        </article>

        <article className="stitch-card dashboard-profile-highlight">
          <div className="dashboard-card-heading">
            <p className="stitch-kicker">Patient profile</p>
            <span
              className={`stitch-status ${profile.completionStatus === "complete" ? "stitch-status-good" : "stitch-status-pending"}`}
            >
              {profileStatus}
            </span>
          </div>
          <h3>{user.name}</h3>
          <p>
            {profile.region || "Region not set"}
            {profile.locale ? ` · ${profile.locale}` : ""}
          </p>
          <div className="dashboard-profile-meta">
            <span>Medical context is optional and user-provided.</span>
          </div>
          <button
            className="stitch-button stitch-button-outline"
            onClick={onEdit}
            type="button"
          >
            View profile details
          </button>
        </article>
      </section>

      {activeAssessmentId ? (
        <section className="stitch-card dashboard-active-assessment">
          <div>
            <p className="stitch-kicker">Your latest assessment</p>
            <p className="stitch-body">
              Return to the saved assessment to see its current status or report.
            </p>
          </div>
          <Link
            className="stitch-button stitch-button-outline"
            href={`/assessments/${encodeURIComponent(activeAssessmentId)}`}
          >
            View assessment
          </Link>
        </section>
      ) : null}

      <section className="dashboard-quick-actions" aria-labelledby="quick-actions-title">
        <h2 className="stitch-section-title" id="quick-actions-title">
          Quick Actions
        </h2>
        <div className="quick-action-grid">
          <Link
            className="quick-action-primary"
            href="/assessments/new"
          >
            <span className="quick-action-topline">
              <span className="quick-action-icon">✚</span>
              <span aria-hidden="true">→</span>
            </span>
            <span>
              <strong>Check Symptoms</strong>
              <span>
                Multilingual AI assessment with structured next steps
              </span>
            </span>
          </Link>
          <div className="quick-action-secondary-grid">
            {quickActions.map((action) => (
              <Link
                className="quick-action-card"
                href={action.href}
                key={action.href}
              >
                <span className={`quick-action-icon quick-action-icon-${action.color}`}>
                  {action.icon}
                </span>
                <span>
                  <strong>{action.label}</strong>
                  <small>{action.description}</small>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="dashboard-content-grid">
        <article className="stitch-card dashboard-history-card">
          <div className="dashboard-section-heading">
            <h2>Recent Assessments</h2>
            <Link href="/patient/diagnosis-history">Diagnosis history</Link>
          </div>
          {recentAssessments.length ? <div className="dashboard-recent-assessments">{recentAssessments.map((assessment) => <Link className="assessment-history-item" key={assessment.assessmentId} href={`/assessments/${encodeURIComponent(assessment.assessmentId)}`}><strong>{assessment.primarySymptom}</strong><span>{new Date(assessment.createdAt).toLocaleDateString()} · {assessment.status}</span></Link>)}</div> : <div className="dashboard-empty-state">
            <span className="quick-action-icon quick-action-icon-lavender" aria-hidden="true">
              ◷
            </span>
            <p>
              Review all your saved symptom assessments and open completed
              reports from your diagnosis history.
            </p>
            <Link
              className="stitch-button stitch-button-outline"
              href="/patient/diagnosis-history"
            >
              View assessment history
            </Link>
          </div>}
        </article>

        <div className="dashboard-side-stack">
          <article className="stitch-card health-summary-card">
            <div className="dashboard-section-heading">
              <h2>Health Profile Summary</h2>
              <button className="text-button" onClick={onEdit} type="button">
                Edit
              </button>
            </div>
            <div className="health-summary-grid">
              <div>
                <span>Known allergies</span>
                <strong>{allergySummary}</strong>
              </div>
              <div>
                <span>Medical conditions</span>
                <strong>{conditionCount}</strong>
              </div>
              <div>
                <span>Medications</span>
                <strong>{medicationCount}</strong>
              </div>
              <div>
                <span>Region</span>
                <strong>{profile.region || "Not set"}</strong>
              </div>
            </div>
            <p className="stitch-caption">
              Information shown here comes from your CuraLink patient profile.
            </p>
          </article>
        </div>
      </section>

      <AiProcessingConsentPanel
        consent={user.aiProcessingConsent}
        pending={consentPending}
        error={consentError}
        onChange={onConsentChange}
      />
    </div>
  );
}
