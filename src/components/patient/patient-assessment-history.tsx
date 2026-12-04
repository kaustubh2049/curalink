"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import {
  getAssessmentHistory,
  getErrorMessage,
} from "@/lib/api";
import type { AssessmentHistoryItem } from "@/lib/api";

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
    <div className="stitch-page-stack">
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
        <section
          aria-label="Previous assessments"
          className="assessment-history-list"
        >
          {assessments.map((assessment) => (
            <Link
              className="stitch-card assessment-history-item"
              href={`/assessments/${encodeURIComponent(assessment.assessmentId)}`}
              key={assessment.assessmentId}
            >
              <div className="assessment-history-item-main">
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
              </div>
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
                <span className="assessment-history-open" aria-hidden="true">
                  View report →
                </span>
              </div>
            </Link>
          ))}
        </section>
      ) : null}
    </div>
  );
}
