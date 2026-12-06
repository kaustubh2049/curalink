import type { AiProcessingConsentState } from "@/lib/api";

export function AiProcessingConsentPanel({
  consent,
  pending,
  error,
  onChange,
}: {
  consent: AiProcessingConsentState;
  pending: boolean;
  error: string;
  onChange: (accepted: boolean) => void;
}) {
  return (
    <section className="stitch-card consent-card">
      <div className="consent-card-heading">
        <div>
          <p className="stitch-kicker">AI processing</p>
          <h2>AI assessment consent</h2>
        </div>
        <span
          className={`stitch-status ${consent.accepted ? "stitch-status-good" : "stitch-status-pending"}`}
        >
          {consent.accepted ? "Enabled" : "Not enabled"}
        </span>
      </div>
      <p className="stitch-body">
        If enabled, your submitted symptoms and a limited portion of your saved
        medical context may be sent to Groq or, if needed, Google Gemini to
        create an informational report. Symptom concepts may also be searched
        with NCBI PubMed; retrieved public article text may be processed by the
        selected AI provider. The report is not a diagnosis or a replacement
        for professional or emergency care. You can revoke consent at any time;
        revoking may not stop processing that is already underway.
      </p>
      {error ? (
        <p className="patient-inline-error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        className={`stitch-button ${consent.accepted ? "stitch-button-outline" : "stitch-button-primary"}`}
        disabled={pending}
        onClick={() => onChange(!consent.accepted)}
        type="button"
      >
        {pending
          ? "Updating consent…"
          : consent.accepted
            ? "Revoke AI processing consent"
            : "Accept and enable AI assessments"}
      </button>
    </section>
  );
}
