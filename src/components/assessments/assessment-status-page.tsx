"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ApiError, getAssessment, getErrorMessage } from "@/lib/api";
import type { AssessmentRecord } from "@/lib/api";
import { AssessmentReport } from "@/components/assessments/assessment-report";

const POLL_INTERVAL_MS = 5000;

function isActiveAssessment(status: AssessmentRecord["status"]): boolean {
  return status === "pending" || status === "processing";
}

function statusLabel(status: AssessmentRecord["status"]): string {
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

function isTransientPollingError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return [408, 429, 500, 502, 503, 504].includes(error.status);
  }
  return error instanceof TypeError;
}

export function AssessmentStatusPage({
  assessmentId,
}: {
  assessmentId: string;
}) {
  const [assessment, setAssessment] = useState<AssessmentRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!assessmentId.trim()) {
      setAssessment(null);
      setError("An assessment ID is required to load this report.");
      setLoading(false);
      return;
    }

    let disposed = false;
    let requestInFlight = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;

    function scheduleNextPoll(): void {
      if (disposed || timer || requestInFlight) {
        return;
      }
      timer = setTimeout(() => {
        timer = undefined;
        void refresh();
      }, POLL_INTERVAL_MS);
    }

    async function refresh(): Promise<void> {
      if (disposed || requestInFlight) {
        return;
      }

      requestInFlight = true;
      const requestController = new AbortController();
      controller = requestController;
      let shouldPollAgain = false;
      try {
        const latest = await getAssessment(
          assessmentId,
          requestController.signal,
        );
        if (disposed) {
          return;
        }
        setAssessment(latest);
        setError("");
        setLoading(false);
        shouldPollAgain = isActiveAssessment(latest.status);
      } catch (requestError) {
        if (disposed) {
          return;
        }
        setError(getErrorMessage(requestError));
        setLoading(false);
        shouldPollAgain = isTransientPollingError(requestError);
      } finally {
        requestInFlight = false;
        if (controller === requestController) {
          controller = undefined;
        }
        if (shouldPollAgain) {
          scheduleNextPoll();
        }
      }
    }

    setAssessment(null);
    setError("");
    setLoading(true);
    void refresh();

    return () => {
      disposed = true;
      if (timer) {
        clearTimeout(timer);
      }
      controller?.abort();
    };
  }, [assessmentId, retry]);

  return (
    <div className="stitch-page-stack">
      <div className="stitch-page-intro assessment-status-heading">
        <div>
          <p className="stitch-kicker">Symptom assessment</p>
          <h2>Your assessment</h2>
        </div>
        {assessment ? (
          <span
            aria-live="polite"
            className={`stitch-status stitch-status-${assessment.status}`}
          >
            {statusLabel(assessment.status)}
          </span>
        ) : null}
      </div>

      {loading && !assessment ? (
        <section className="stitch-card assessment-loading">
          <span className="stitch-spinner" aria-hidden="true" />
          <p>Loading your assessment…</p>
        </section>
      ) : null}

      {error ? (
        <section className="stitch-card">
          <h2>We could not load this assessment</h2>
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

      {assessment?.status === "pending" ? (
        <section className="stitch-card assessment-loading" role="status">
          <span className="stitch-spinner" aria-hidden="true" />
          <p>Your assessment is waiting to be processed.</p>
        </section>
      ) : null}
      {assessment?.status === "processing" ? (
        <section className="stitch-card assessment-loading" role="status">
          <span className="stitch-spinner" aria-hidden="true" />
          <p>
            Your report is being prepared. This may take a little while.
          </p>
        </section>
      ) : null}

      {assessment?.status === "failed" ? (
        <section className="assessment-failure-card" role="alert">
          <span className="assessment-warning-icon" aria-hidden="true">
            !
          </span>
          <div>
            <h2>Assessment processing failed</h2>
            <p className="report-copy">
              {assessment.lastError ||
                "The report could not be generated. Please try again later."}
            </p>
            <Link
              className="stitch-button stitch-button-primary"
              href="/assessments/new"
            >
              Start a new assessment
            </Link>
          </div>
        </section>
      ) : null}

      {assessment?.status === "completed" && assessment.result ? (
        <AssessmentReport assessment={assessment} report={assessment.result} />
      ) : null}
      {assessment?.status === "completed" && !assessment.result ? (
        <section className="stitch-card">
          <p className="patient-inline-error" role="alert">
            The assessment completed, but its report is not available in the
            server response.
          </p>
        </section>
      ) : null}
    </div>
  );
}
