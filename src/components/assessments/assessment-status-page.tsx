"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ApiError, getAssessment, getErrorMessage } from "@/lib/api";
import type { AssessmentRecord } from "@/lib/api";
import { AssessmentReport } from "@/components/assessments/assessment-report";
import { getAssessmentProgress } from "@/components/assessments/assessment-progress";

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
  const [progressClock, setProgressClock] = useState(Date.now());

  useEffect(() => {
    let disposed = false;
    let requestInFlight = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let pollAttempt = 0;
    let currentStatus: AssessmentRecord["status"] | "unknown" = "unknown";
    let stopReason: string | null = null;

    if (!assessmentId.trim()) {
      setAssessment(null);
      setError("An assessment ID is required to load this report.");
      setLoading(false);
      stopReason = "invalid-assessment-id";
      console.info("[assessment-poll] stopped", {
        assessmentId,
        status: currentStatus,
        pollAttempt,
        reason: stopReason,
      });
      return;
    }

    function scheduleNextPoll(): void {
      if (disposed || timer || requestInFlight) {
        return;
      }
      const nextPollAt = new Date(Date.now() + POLL_INTERVAL_MS).toISOString();
      console.info("[assessment-poll] scheduled", {
        assessmentId,
        status: currentStatus,
        pollAttempt,
        nextPollAt,
      });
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
      const attempt = ++pollAttempt;
      const startedAt = new Date();
      let shouldPollAgain = false;
      console.info("[assessment-poll] request started", {
        assessmentId,
        status: currentStatus,
        pollAttempt: attempt,
        startedAt: startedAt.toISOString(),
      });
      try {
        const latest = await getAssessment(
          assessmentId,
          requestController.signal,
        );
        const endedAt = new Date();
        if (disposed) {
          console.info("[assessment-poll] response received after cleanup", {
            assessmentId,
            status: latest.status,
            pollAttempt: attempt,
            startedAt: startedAt.toISOString(),
            endedAt: endedAt.toISOString(),
            durationMs: endedAt.getTime() - startedAt.getTime(),
            stopReason,
          });
          return;
        }
        setAssessment(latest);
        setError("");
        setLoading(false);
        currentStatus = latest.status;
        shouldPollAgain = isActiveAssessment(latest.status);
        console.info("[assessment-poll] response received", {
          assessmentId,
          status: latest.status,
          recordIdMatches: latest._id === assessmentId,
          resultExists: latest.result != null,
          resultIsEmpty:
            latest.result == null
              ? null
              : Object.keys(latest.result).length === 0,
          pollAttempt: attempt,
          startedAt: startedAt.toISOString(),
          endedAt: endedAt.toISOString(),
          durationMs: endedAt.getTime() - startedAt.getTime(),
        });
        if (!shouldPollAgain) {
          stopReason = `terminal-status:${latest.status}`;
          console.info("[assessment-poll] stopped", {
            assessmentId,
            status: latest.status,
            pollAttempt: attempt,
            reason: stopReason,
          });
        }
      } catch (requestError) {
        if (disposed) {
          const endedAt = new Date();
          console.info("[assessment-poll] request aborted after cleanup", {
            assessmentId,
            status: currentStatus,
            pollAttempt: attempt,
            startedAt: startedAt.toISOString(),
            endedAt: endedAt.toISOString(),
            durationMs: endedAt.getTime() - startedAt.getTime(),
            stopReason,
          });
          return;
        }
        const endedAt = new Date();
        setError(getErrorMessage(requestError));
        setLoading(false);
        shouldPollAgain = isTransientPollingError(requestError);
        console.info("[assessment-poll] request failed", {
          assessmentId,
          status: currentStatus,
          apiErrorStatus:
            requestError instanceof ApiError ? requestError.status : null,
          apiErrorCode:
            requestError instanceof ApiError ? requestError.code ?? null : null,
          pollAttempt: attempt,
          startedAt: startedAt.toISOString(),
          endedAt: endedAt.toISOString(),
          durationMs: endedAt.getTime() - startedAt.getTime(),
        });
        if (!shouldPollAgain) {
          stopReason = "non-transient-error";
          console.info("[assessment-poll] stopped", {
            assessmentId,
            status: currentStatus,
            pollAttempt: attempt,
            reason: stopReason,
          });
        }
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
      if (!stopReason) {
        stopReason = "effect-cleanup";
        console.info("[assessment-poll] stopped", {
          assessmentId,
          status: currentStatus,
          pollAttempt,
          reason: stopReason,
        });
      }
      if (timer) {
        clearTimeout(timer);
      }
      controller?.abort();
    };
  }, [assessmentId, retry]);

  const currentAssessmentStatus = assessment?.status;
  useEffect(() => {
    if (currentAssessmentStatus !== "pending" && currentAssessmentStatus !== "processing") return;
    const timer = setInterval(() => setProgressClock(Date.now()), 900);
    return () => clearInterval(timer);
  }, [currentAssessmentStatus]);

  const progress = assessment
    ? getAssessmentProgress(
        assessment.status,
        assessment.createdAt,
        assessment.agentRuns,
        assessment.result?.researchStatus,
        assessment.processingStartedAt,
        progressClock,
      )
    : [];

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

      {assessment && progress.length > 0 ? (
        <section className="assessment-progress-card" aria-label="Assessment progress">
          <div className="assessment-progress-heading">
            <span className="assessment-progress-orbit" aria-hidden="true"><span /></span>
            <div>
              <p className="stitch-kicker">Your assessment</p>
              <h3>{assessment.status === "completed" ? "Your report is ready" : "Preparing your report"}</h3>
              <p>{assessment.status === "pending" ? "Your assessment is in the processing queue." : assessment.status === "processing" ? "We’re organizing the information you shared." : "The assessment stages are complete."}</p>
            </div>
          </div>
          <ol className="assessment-progress-list">
            {progress.map(({ stage, state, detail }) => (
              <li className={`assessment-progress-step is-${state}`} key={stage.id}>
                <span className="assessment-progress-marker" aria-hidden="true">
                  {state === "completed" ? "✓" : state === "skipped" ? "–" : stage.icon}
                </span>
                <div className="assessment-progress-copy">
                  <div className="assessment-progress-title-row">
                    <h4><span>{stage.name}</span><span aria-hidden="true"> · </span>{stage.title}</h4>
                    <span className="assessment-progress-state">
                      {detail ?? (state === "active" ? "In progress" : state === "completed" ? "Complete" : state === "skipped" ? "Not required" : "Waiting")}
                    </span>
                  </div>
                  <p>{stage.description}</p>
                </div>
              </li>
            ))}
          </ol>
          {assessment.status !== "completed" ? (
            <p className="assessment-progress-footnote">Progress is an illustration while your assessment is processed. The saved report status is authoritative.</p>
          ) : null}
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
