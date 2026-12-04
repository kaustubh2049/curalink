"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";

import { AiProcessingConsentPanel } from "@/components/assessments/ai-processing-consent-panel";
import {
  createAssessment,
  getErrorMessage,
} from "@/lib/api";
import type { AiProcessingConsentState } from "@/lib/api";
import {
  clearAssessmentDraft,
  readAssessmentDraft,
  saveActiveAssessmentId,
  saveAssessmentDraft,
} from "@/lib/assessment-session";

const assessmentLanguages = [
  "Bengali",
  "English",
  "Gujarati",
  "Hindi",
  "Kannada",
  "Malayalam",
  "Marathi",
  "Punjabi",
  "Tamil",
  "Telugu",
  "Urdu",
];

type AssessmentFieldName =
  | "primary"
  | "additional"
  | "duration"
  | "severity"
  | "onset"
  | "bodyLocation"
  | "notes"
  | "inputLanguage"
  | "preferredLanguage";

type FormValues = Record<AssessmentFieldName, string>;
type FieldErrors = Partial<Record<AssessmentFieldName, string>>;

function initialValues(language: string): FormValues {
  return {
    primary: "",
    additional: "",
    duration: "",
    severity: "",
    onset: "",
    bodyLocation: "",
    notes: "",
    inputLanguage: language,
    preferredLanguage: language,
  };
}

function isFormValues(value: unknown): value is FormValues {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  const fields: AssessmentFieldName[] = [
    "primary",
    "additional",
    "duration",
    "severity",
    "onset",
    "bodyLocation",
    "notes",
    "inputLanguage",
    "preferredLanguage",
  ];
  return fields.every((field) => typeof record[field] === "string");
}

function languageForLocale(locale?: string): string {
  const code = locale?.toLowerCase().split("-")[0];
  const languageByCode: Record<string, string> = {
    bn: "Bengali",
    en: "English",
    gu: "Gujarati",
    hi: "Hindi",
    kn: "Kannada",
    ml: "Malayalam",
    mr: "Marathi",
    pa: "Punjabi",
    ta: "Tamil",
    te: "Telugu",
    ur: "Urdu",
  };
  return code ? languageByCode[code] ?? "English" : "English";
}

function linesFromText(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function AssessmentField({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="stitch-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint ? <span className="stitch-field-hint">{hint}</span> : null}
      {error ? (
        <span className="stitch-field-error" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function validate(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  const primary = values.primary.trim();
  const additional = linesFromText(values.additional);
  const severity = Number(values.severity);

  if (primary.length < 2) {
    errors.primary = "Enter a primary symptom of at least 2 characters.";
  } else if (primary.length > 200) {
    errors.primary = "The primary symptom must be 200 characters or fewer.";
  }
  if (additional.length > 20) {
    errors.additional = "Enter no more than 20 additional symptoms.";
  } else if (additional.some((symptom) => symptom.length > 200)) {
    errors.additional = "Each additional symptom must be 200 characters or fewer.";
  }
  if (!values.duration.trim()) {
    errors.duration = "Enter how long you have had this symptom.";
  } else if (values.duration.trim().length > 100) {
    errors.duration = "Duration must be 100 characters or fewer.";
  }
  if (!Number.isInteger(severity) || severity < 1 || severity > 10) {
    errors.severity = "Choose a whole number from 1 to 10.";
  }
  if (!["sudden", "gradual", "unknown"].includes(values.onset)) {
    errors.onset = "Select how the symptom began.";
  }
  if (values.bodyLocation.trim().length > 100) {
    errors.bodyLocation = "Body location must be 100 characters or fewer.";
  }
  if (values.notes.trim().length > 2000) {
    errors.notes = "Additional notes must be 2,000 characters or fewer.";
  }
  if (!values.inputLanguage) {
    errors.inputLanguage = "Select the language used for your symptoms.";
  }
  if (!values.preferredLanguage) {
    errors.preferredLanguage = "Select a language for your report.";
  }
  return errors;
}

export function SymptomAssessmentForm({
  userId,
  locale,
  consent,
  consentPending,
  consentError,
  onConsentChange,
}: {
  userId: string;
  locale?: string;
  consent: AiProcessingConsentState;
  consentPending: boolean;
  consentError: string;
  onConsentChange: (accepted: boolean) => void;
}) {
  const router = useRouter();
  const inFlight = useRef(false);
  const preferredLanguage = languageForLocale(locale);
  const [values, setValues] = useState<FormValues>(() =>
    initialValues(preferredLanguage),
  );
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const savedDraft = readAssessmentDraft(userId);
    if (isFormValues(savedDraft)) {
      setValues(savedDraft);
    } else {
      setValues(initialValues(preferredLanguage));
      if (savedDraft !== null) {
        clearAssessmentDraft(userId);
      }
    }
    setErrors({});
    setSubmitError("");
    setLoadedUserId(userId);
  }, [preferredLanguage, userId]);

  useEffect(() => {
    if (loadedUserId !== userId) {
      return;
    }
    const hasInput = [
      values.primary,
      values.additional,
      values.duration,
      values.severity,
      values.onset,
      values.bodyLocation,
      values.notes,
    ].some((value) => value.trim()) ||
    values.inputLanguage !== preferredLanguage ||
    values.preferredLanguage !== preferredLanguage;
    if (hasInput) {
      saveAssessmentDraft(userId, values);
    } else {
      clearAssessmentDraft(userId);
    }
  }, [loadedUserId, preferredLanguage, userId, values]);

  function updateField(field: AssessmentFieldName, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) {
      return;
    }
    if (!consent.accepted) {
      setSubmitError("Accept AI processing consent before submitting.");
      return;
    }

    const fieldErrors = validate(values);
    setErrors(fieldErrors);
    setSubmitError("");
    if (Object.keys(fieldErrors).length > 0) {
      return;
    }

    if (
      values.onset !== "sudden" &&
      values.onset !== "gradual" &&
      values.onset !== "unknown"
    ) {
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    try {
      const bodyLocation = values.bodyLocation.trim();
      const notes = values.notes.trim();
      const result = await createAssessment({
        symptoms: {
          primary: values.primary.trim(),
          additional: linesFromText(values.additional),
          duration: values.duration.trim(),
          severity: Number(values.severity),
          onset: values.onset,
          ...(bodyLocation ? { bodyLocation } : {}),
          ...(notes ? { notes } : {}),
        },
        inputLanguage: values.inputLanguage,
        preferredLanguage: values.preferredLanguage,
      });
      saveActiveAssessmentId(userId, result.assessmentId);
      clearAssessmentDraft(userId);
      router.push(`/assessments/${encodeURIComponent(result.assessmentId)}`);
    } catch (error) {
      setSubmitError(getErrorMessage(error));
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  function discardDraft() {
    clearAssessmentDraft(userId);
    setValues(initialValues(preferredLanguage));
    setErrors({});
    setSubmitError("");
  }

  return (
    <div className="stitch-page-stack">
      <section className="stitch-page-intro">
        <div>
          <p className="stitch-kicker">Guided symptom check</p>
          <h2>Tell us what you’re experiencing</h2>
          <p className="stitch-body">
            Share a few details to create an informational assessment. Include
            only information you are comfortable submitting.
          </p>
        </div>
        <Link className="stitch-button stitch-button-outline" href="/">
          Back to dashboard
        </Link>
      </section>

      <AiProcessingConsentPanel
        consent={consent}
        pending={consentPending}
        error={consentError}
        onChange={onConsentChange}
      />

      <form className="stitch-card symptom-form" noValidate onSubmit={submit}>
        <div className="stitch-form-heading">
          <div>
            <p className="stitch-kicker">Assessment details</p>
            <h2>Describe your symptoms</h2>
          </div>
          <span className="stitch-required-note">* Required</span>
        </div>

        {submitError ? (
          <p className="patient-inline-error" role="alert">
            {submitError}
          </p>
        ) : null}
        {!consent.accepted ? (
          <p className="stitch-notice">
            AI processing consent is required before an assessment can be
            submitted.
          </p>
        ) : null}

        <AssessmentField
          id="primary-symptom"
          label="Primary symptom *"
          error={errors.primary}
        >
          <input
            aria-describedby={errors.primary ? "primary-symptom-error" : undefined}
            aria-invalid={Boolean(errors.primary)}
            id="primary-symptom"
            maxLength={200}
            onChange={(event) => updateField("primary", event.target.value)}
            value={values.primary}
          />
        </AssessmentField>

        <AssessmentField
          id="additional-symptoms"
          label="Additional symptoms"
          error={errors.additional}
          hint="Optional. Enter one symptom per line, up to 20."
        >
          <textarea
            aria-describedby={errors.additional ? "additional-symptoms-error" : undefined}
            aria-invalid={Boolean(errors.additional)}
            id="additional-symptoms"
            maxLength={4019}
            onChange={(event) => updateField("additional", event.target.value)}
            rows={4}
            value={values.additional}
          />
        </AssessmentField>

        <div className="stitch-form-grid">
          <AssessmentField
            id="symptom-duration"
            label="Duration *"
            error={errors.duration}
            hint="For example, “2 days” or “about a month”."
          >
            <input
              aria-describedby={errors.duration ? "symptom-duration-error" : undefined}
              aria-invalid={Boolean(errors.duration)}
              id="symptom-duration"
              maxLength={100}
              onChange={(event) => updateField("duration", event.target.value)}
              value={values.duration}
            />
          </AssessmentField>
          <AssessmentField
            id="symptom-severity"
            label="Severity (1–10) *"
            error={errors.severity}
          >
            <input
              aria-describedby={errors.severity ? "symptom-severity-error" : undefined}
              aria-invalid={Boolean(errors.severity)}
              id="symptom-severity"
              max={10}
              min={1}
              onChange={(event) => updateField("severity", event.target.value)}
              step={1}
              type="number"
              value={values.severity}
            />
          </AssessmentField>
          <AssessmentField
            id="symptom-onset"
            label="Onset *"
            error={errors.onset}
          >
            <select
              aria-describedby={errors.onset ? "symptom-onset-error" : undefined}
              aria-invalid={Boolean(errors.onset)}
              id="symptom-onset"
              onChange={(event) => updateField("onset", event.target.value)}
              value={values.onset}
            >
              <option value="">Select onset</option>
              <option value="sudden">Sudden</option>
              <option value="gradual">Gradual</option>
              <option value="unknown">Not sure</option>
            </select>
          </AssessmentField>
          <AssessmentField
            id="body-location"
            label="Body location"
            error={errors.bodyLocation}
            hint="Optional."
          >
            <input
              aria-describedby={errors.bodyLocation ? "body-location-error" : undefined}
              aria-invalid={Boolean(errors.bodyLocation)}
              id="body-location"
              maxLength={100}
              onChange={(event) => updateField("bodyLocation", event.target.value)}
              value={values.bodyLocation}
            />
          </AssessmentField>
        </div>

        <AssessmentField
          id="assessment-notes"
          label="Additional notes"
          error={errors.notes}
          hint="Optional. Avoid names, contact details, and other identifying information."
        >
          <textarea
            aria-describedby={errors.notes ? "assessment-notes-error" : undefined}
            aria-invalid={Boolean(errors.notes)}
            id="assessment-notes"
            maxLength={2000}
            onChange={(event) => updateField("notes", event.target.value)}
            rows={4}
            value={values.notes}
          />
        </AssessmentField>

        <div className="stitch-form-grid">
          <AssessmentField
            id="input-language"
            label="Language used for symptoms *"
            error={errors.inputLanguage}
          >
            <select
              aria-describedby={errors.inputLanguage ? "input-language-error" : undefined}
              aria-invalid={Boolean(errors.inputLanguage)}
              id="input-language"
              onChange={(event) =>
                updateField("inputLanguage", event.target.value)
              }
              value={values.inputLanguage}
            >
              {assessmentLanguages.map((language) => (
                <option key={language} value={language}>
                  {language}
                </option>
              ))}
            </select>
          </AssessmentField>
          <AssessmentField
            id="preferred-language"
            label="Preferred report language *"
            error={errors.preferredLanguage}
          >
            <select
              aria-describedby={errors.preferredLanguage ? "preferred-language-error" : undefined}
              aria-invalid={Boolean(errors.preferredLanguage)}
              id="preferred-language"
              onChange={(event) =>
                updateField("preferredLanguage", event.target.value)
              }
              value={values.preferredLanguage}
            >
              {assessmentLanguages.map((language) => (
                <option key={language} value={language}>
                  {language}
                </option>
              ))}
            </select>
          </AssessmentField>
        </div>

        <div className="stitch-form-actions">
          <button
            className="stitch-button stitch-button-primary"
            disabled={submitting || consentPending || !consent.accepted}
            type="submit"
          >
            {submitting ? "Submitting…" : "Submit symptoms"}
          </button>
          <Link className="stitch-button stitch-button-outline" href="/">
            Cancel
          </Link>
          <button
            className="text-button"
            disabled={submitting}
            onClick={discardDraft}
            type="button"
          >
            Discard draft
          </button>
        </div>
      </form>
    </div>
  );
}
