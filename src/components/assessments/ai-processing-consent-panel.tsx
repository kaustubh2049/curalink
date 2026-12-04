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
        If enabled, your submitted symptoms and saved medical context are sent
        to Groq, or to the local Ollama fallback if Groq is unavailable, to
        create an informational report. The report is not a diagnosis or a
        replacement for professional or emergency care. You can revoke consent
        at any time; revoking may not stop processing that is already underway.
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
