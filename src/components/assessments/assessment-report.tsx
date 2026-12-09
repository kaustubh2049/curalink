import Link from "next/link";

import type { AssessmentRecord, AssessmentReport as ReportData } from "@/lib/api";

function formattedDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

export function AssessmentReport({
  assessment,
  report,
}: {
  assessment: AssessmentRecord;
  report: ReportData;
}) {
  const urgencyLabel =
    report.urgency.charAt(0).toUpperCase() + report.urgency.slice(1);

  return (
    <div className="assessment-report stitch-page-stack" dir="auto">
      <div className="stitch-notice assessment-info-banner" role="note">
        <span className="assessment-info-icon" aria-hidden="true">
          i
        </span>
        <p>
          <strong>AI-generated informational guidance:</strong> This report is
          not a confirmed medical diagnosis. Share it with a licensed clinician
          for evaluation.
        </p>
      </div>

      <section className="stitch-card assessment-summary-card">
        <div className="assessment-summary-content">
          <div className="assessment-summary-meta">
            <span className={`urgency-label urgency-${report.urgency}`}>
              {urgencyLabel} urgency
            </span>
            <span>
              {formattedDate(assessment.createdAt)} ·{" "}
              {assessment.preferredLanguage}
            </span>
          </div>
          <h2>Assessment Summary</h2>
          <p className="stitch-body report-copy">{report.summary}</p>
          <div className="assessment-urgency-reason">
            <h3>Urgency reason</h3>
            <p className="report-copy">{report.urgencyReason}</p>
          </div>
        </div>
        <Link className="stitch-button stitch-button-outline" href="/">
          Return to dashboard
        </Link>
      </section>

      {assessment.clinicianReviews?.length ? (
        <section className="stitch-card patient-clinician-reviews" aria-labelledby="patient-clinician-reviews-title">
          <div className="patient-clinician-reviews-heading">
            <div><p className="stitch-kicker">Your care team</p><h2 id="patient-clinician-reviews-title">Clinician review</h2></div>
            <span className="patient-clinician-review-count">{assessment.clinicianReviews.length} {assessment.clinicianReviews.length === 1 ? "review" : "reviews"}</span>
          </div>
          <p className="stitch-body">These notes are the clinician’s independent review and are separate from the AI-generated report above.</p>
          <div className="patient-clinician-review-list">
            {assessment.clinicianReviews.map((review, index) => (
              <article className="patient-clinician-review" key={`${review.updatedAt}-${index}`}>
                <div><strong>{review.clinicianName}</strong><time dateTime={review.updatedAt}>{formattedDate(review.updatedAt)}</time></div>
                <p dir="auto">{review.notes}</p>
                <small>{review.status === "completed" ? "Review completed" : "Review in progress"}</small>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {report.warningSigns.length > 0 ? (
        <section
          className={`assessment-warning-card assessment-warning-${report.urgency}`}
          role={report.urgency === "emergency" ? "alert" : "note"}
        >
          <span className="assessment-warning-icon" aria-hidden="true">
            !
          </span>
          <div>
            <h2>Warning signs</h2>
            <ul className="report-list">
              {report.warningSigns.map((warning, index) => (
                <li className="report-copy" dir="auto" key={`${index}-${warning}`}>
                  {warning}
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <div className="assessment-report-grid">
        <div className="assessment-report-main">
          <section className="stitch-card">
            <h2>Possible Conditions to Discuss</h2>
            {report.possibleExplanations.length ? (
              <div className="assessment-explanation-list">
                {report.possibleExplanations.map((explanation, index) => (
                  <article
                    className="assessment-explanation"
                    key={`${index}-${explanation.name}`}
                  >
                    <h3 className="report-copy">{explanation.name}</h3>
                    <p className="report-copy">{explanation.reason}</p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="stitch-empty-state">
                No possible explanations were included in this report.
              </p>
            )}
          </section>

          {report.researchStatus ? (
            <section className="stitch-card assessment-research-card">
              <h2>Related PubMed research</h2>
              <p className="stitch-body">
                {report.researchStatus === "skipped"
                  ? "Literature retrieval was skipped because the risk assessment called for urgent attention."
                  : report.researchStatus === "unavailable"
                    ? "PubMed research could not be retrieved for this assessment."
                    : report.researchStatus === "empty"
                      ? "No relevant PubMed records were found for the symptom concepts."
                      : "These articles provide general context. They do not establish a diagnosis for you."}
              </p>
              {report.researchSources?.length ? (
                <div className="assessment-research-list">
                  {report.researchSources.map((source) => (
                  <article className="assessment-research-item" key={source.pmid}>
                    <h3 className="report-copy">{source.title}</h3>
                    <p className="report-copy">
                      {[source.authors.slice(0, 3).join(", "), source.journal, source.publicationDate]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="report-copy">{source.relevanceSummary}</p>
                    <p className="report-copy">
                      PMID {source.pmid}{source.doi ? ` · DOI ${source.doi}` : ""}
                    </p>
                    <a href={source.url} rel="noreferrer" target="_blank">
                      Open PubMed record
                    </a>
                    {source.abstract ? (
                      <details>
                        <summary>Abstract from PubMed</summary>
                        <p className="report-copy">{source.abstract}</p>
                      </details>
                    ) : null}
                  </article>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}

          <section className="stitch-card">
            <h2>Your submitted symptoms</h2>
            <dl className="assessment-symptom-details">
              <div>
                <dt>Primary symptom</dt>
                <dd dir="auto">{assessment.symptoms.primary}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd dir="auto">{assessment.symptoms.duration}</dd>
              </div>
              <div>
                <dt>Severity</dt>
                <dd>{assessment.symptoms.severity} / 10</dd>
              </div>
              <div>
                <dt>Onset</dt>
                <dd>{assessment.symptoms.onset}</dd>
              </div>
              {assessment.symptoms.bodyLocation ? (
                <div>
                  <dt>Body location</dt>
                  <dd dir="auto">{assessment.symptoms.bodyLocation}</dd>
                </div>
              ) : null}
            </dl>
            {assessment.symptoms.additional.length ? (
              <p className="report-copy assessment-additional-symptoms">
                <strong>Additional symptoms:</strong>{" "}
                {assessment.symptoms.additional.join(", ")}
              </p>
            ) : null}
          </section>
        </div>

        <aside className="assessment-report-aside">
          <section className="assessment-recommendations-card">
            <h2>Recommended Next Steps</h2>
            {report.recommendations.length ? (
              <ul className="report-list">
                {report.recommendations.map((recommendation, index) => (
                  <li
                    className="report-copy"
                    dir="auto"
                    key={`${index}-${recommendation}`}
                  >
                    {recommendation}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No recommendations were included in this report.</p>
            )}
          </section>

          <section className="stitch-card assessment-disclaimer-card">
            <h2>Medical disclaimer</h2>
            <p className="report-copy">{report.disclaimer}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
