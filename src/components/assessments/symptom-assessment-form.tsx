"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";

import { AiProcessingConsentPanel } from "@/components/assessments/ai-processing-consent-panel";
import { createAssessment, getErrorMessage } from "@/lib/api";
import type { AiProcessingConsentState, AssessmentSubmission } from "@/lib/api";
import {
  clearAssessmentDraft,
  readAssessmentDraft,
  saveActiveAssessmentId,
  saveAssessmentDraft,
} from "@/lib/assessment-session";

const assessmentLanguages = [
  { name: "English", native: "English" },
  { name: "Hindi", native: "हिन्दी" },
  { name: "Marathi", native: "मराठी" },
  { name: "Gujarati", native: "ગુજરાતી" },
  { name: "Bengali", native: "বাংলা" },
  { name: "Tamil", native: "தமிழ்" },
  { name: "Telugu", native: "తెలుగు" },
  { name: "Kannada", native: "ಕನ್ನಡ" },
  { name: "Malayalam", native: "മലയാളം" },
  { name: "Punjabi", native: "ਪੰਜਾਬੀ" },
  { name: "Urdu", native: "اردو" },
] as const;

type AssessmentLanguage = (typeof assessmentLanguages)[number]["name"];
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
export type FormValues = Record<AssessmentFieldName, string>;
type FieldErrors = Partial<Record<AssessmentFieldName, string>>;

const suggestedSymptoms = ["Dry cough", "Fever", "Sore throat", "Body ache"];
const durationChoices = ["Today", "2–3 days", "4–7 days", "Over a week"];

function initialValues(language: AssessmentLanguage): FormValues {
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

function isAssessmentLanguage(value: string): value is AssessmentLanguage {
  return assessmentLanguages.some((language) => language.name === value);
}

function isFormValues(value: unknown): value is FormValues {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  const fields: AssessmentFieldName[] = [
    "primary", "additional", "duration", "severity", "onset", "bodyLocation", "notes", "inputLanguage", "preferredLanguage",
  ];
  return fields.every((field) => typeof record[field] === "string");
}

function languageForLocale(locale?: string): AssessmentLanguage {
  const code = locale?.toLowerCase().split("-")[0];
  const languageByCode: Record<string, AssessmentLanguage> = {
    bn: "Bengali", en: "English", gu: "Gujarati", hi: "Hindi", kn: "Kannada", ml: "Malayalam",
    mr: "Marathi", pa: "Punjabi", ta: "Tamil", te: "Telugu", ur: "Urdu",
  };
  return code ? languageByCode[code] ?? "English" : "English";
}

function linesFromText(value: string): string[] {
  return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}

function AssessmentField({
  id, label, error, hint, children,
}: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="stitch-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint ? <span className="stitch-field-hint">{hint}</span> : null}
      {error ? <span className="stitch-field-error" id={`${id}-error`} role="alert">{error}</span> : null}
    </div>
  );
}

export function validateAssessmentValues(values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  const primary = values.primary.trim();
  const additional = linesFromText(values.additional);
  const severity = Number(values.severity);
  if (primary.length < 2) errors.primary = "Enter a primary symptom of at least 2 characters.";
  else if (primary.length > 200) errors.primary = "The primary symptom must be 200 characters or fewer.";
  if (additional.length > 20) errors.additional = "Enter no more than 20 additional symptoms.";
  else if (additional.some((symptom) => symptom.length > 200)) errors.additional = "Each additional symptom must be 200 characters or fewer.";
  if (!values.duration.trim()) errors.duration = "Enter how long you have had this symptom.";
  else if (values.duration.trim().length > 100) errors.duration = "Duration must be 100 characters or fewer.";
  if (!Number.isInteger(severity) || severity < 1 || severity > 10) errors.severity = "Choose a whole number from 1 to 10.";
  if (!["sudden", "gradual", "unknown"].includes(values.onset)) errors.onset = "Select how the symptom began.";
  if (values.bodyLocation.trim().length > 100) errors.bodyLocation = "Body location must be 100 characters or fewer.";
  if (values.notes.trim().length > 2000) errors.notes = "Additional notes must be 2,000 characters or fewer.";
  if (!isAssessmentLanguage(values.inputLanguage)) errors.inputLanguage = "Select the language used for your symptoms.";
  if (!isAssessmentLanguage(values.preferredLanguage)) errors.preferredLanguage = "Select a language for your report.";
  return errors;
}

export function buildAssessmentSubmission(values: FormValues): AssessmentSubmission {
  if (values.onset !== "sudden" && values.onset !== "gradual" && values.onset !== "unknown") {
    throw new Error("A valid symptom onset is required.");
  }
  const bodyLocation = values.bodyLocation.trim();
  const notes = values.notes.trim();
  return {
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
  };
}

function languageName(name: string): string {
  return assessmentLanguages.find((language) => language.name === name)?.native ?? name;
}

export function SymptomAssessmentForm({
  userId, locale, consent, consentPending, consentError, onConsentChange,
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
  const [values, setValues] = useState<FormValues>(() => initialValues(preferredLanguage));
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);

  useEffect(() => {
    const savedDraft = readAssessmentDraft(userId);
    if (isFormValues(savedDraft)) setValues(savedDraft);
    else {
      setValues(initialValues(preferredLanguage));
      if (savedDraft !== null) clearAssessmentDraft(userId);
    }
    setErrors({});
    setSubmitError("");
    setStep(1);
    setLoadedUserId(userId);
  }, [preferredLanguage, userId]);

  useEffect(() => {
    if (loadedUserId !== userId) return;
    const hasInput = [values.primary, values.additional, values.duration, values.severity, values.onset, values.bodyLocation, values.notes].some((value) => value.trim()) ||
      values.inputLanguage !== preferredLanguage || values.preferredLanguage !== preferredLanguage;
    if (hasInput) saveAssessmentDraft(userId, values);
    else clearAssessmentDraft(userId);
  }, [loadedUserId, preferredLanguage, userId, values]);

  function updateField(field: AssessmentFieldName, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function toggleSuggestedSymptom(symptom: string) {
    const current = linesFromText(values.additional);
    const exists = current.some((item) => item.toLocaleLowerCase() === symptom.toLocaleLowerCase());
    updateField("additional", (exists ? current.filter((item) => item.toLocaleLowerCase() !== symptom.toLocaleLowerCase()) : [...current, symptom]).join("\n"));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    if (!consent.accepted) {
      setSubmitError("Accept AI processing consent before submitting.");
      return;
    }
    const fieldErrors = validateAssessmentValues(values);
    setErrors(fieldErrors);
    setSubmitError("");
    if (Object.keys(fieldErrors).length > 0) return;
    if (values.onset !== "sudden" && values.onset !== "gradual" && values.onset !== "unknown") return;

    inFlight.current = true;
    setSubmitting(true);
    try {
      const result = await createAssessment(buildAssessmentSubmission(values));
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
    setStep(1);
  }

  return (
    <div className="stitch-page-stack assessment-stitch">
      <section className="assessment-form-intro">
        <div><p className="stitch-kicker">Patient care</p><h2>AI Symptom Assessment</h2><p>Share what you’re experiencing in a few guided steps.</p></div>
        <Link className="assessment-action-secondary" href="/">Back to dashboard</Link>
      </section>
      <section className="assessment-stepper" aria-label="Assessment progress">
        {["Language", "Symptoms", "Progress", "Results"].map((label, index) => {
          const number = index + 1;
          const canNavigate = number === 1 || number === 2;
          const active = number === step;
          return (
            <button
              aria-current={active ? "step" : undefined}
              aria-disabled={!canNavigate || undefined}
              className={`assessment-step-tab${active ? " is-active" : ""}${number < step ? " is-complete" : ""}`}
              disabled={!canNavigate}
              key={label}
              onClick={() => canNavigate && setStep(number as 1 | 2)}
              type="button"
            >
              <span>{number < step ? "✓" : number}</span>{label}
            </button>
          );
        })}
      </section>

      <AiProcessingConsentPanel consent={consent} pending={consentPending} error={consentError} onChange={onConsentChange} />

      {step === 1 ? (
        <section className="assessment-panel">
          <div className="assessment-panel-heading">
            <div><p className="stitch-kicker">Guided assessment · Step 1 of 2</p><h2>Choose your preferred language</h2><p>Use the language you’re most comfortable with. You can also choose a different language for the report.</p></div>
            <span className="assessment-language-count">文&nbsp; 11 languages</span>
          </div>
          <div className="assessment-language-grid" role="group" aria-label="Language used for symptoms">
            {assessmentLanguages.map(({ name, native }) => (
              <button
                aria-pressed={values.inputLanguage === name}
                className={`assessment-language-card${values.inputLanguage === name ? " is-selected" : ""}`}
                key={name}
                onClick={() => {
                  updateField("inputLanguage", name);
                  if (values.preferredLanguage === values.inputLanguage) updateField("preferredLanguage", name);
                }}
                type="button"
              >
                <span>{native}</span><small>{name}</small>
              </button>
            ))}
          </div>
          {errors.inputLanguage ? <p className="stitch-field-error" role="alert">{errors.inputLanguage}</p> : null}
          <div className="assessment-language-report">
            <label htmlFor="preferred-language">Language for your report</label>
            <select id="preferred-language" value={values.preferredLanguage} onChange={(event) => updateField("preferredLanguage", event.target.value)}>
              {assessmentLanguages.map(({ name }) => <option key={name} value={name}>{languageName(name)} · {name}</option>)}
            </select>
            {errors.preferredLanguage ? <span className="stitch-field-error" role="alert">{errors.preferredLanguage}</span> : null}
          </div>
          <div className="assessment-step-actions assessment-step-actions-end">
            <button className="assessment-action-primary" onClick={() => setStep(2)} type="button">Continue to symptoms <span aria-hidden="true">→</span></button>
          </div>
        </section>
      ) : (
        <form className="assessment-panel" noValidate onSubmit={(event) => void submit(event)}>
          <div className="assessment-panel-heading">
            <div><p className="stitch-kicker">Guided assessment · Step 2 of 2</p><h2>Tell us what you’re experiencing</h2><p>Describe your symptoms naturally. Include when they began, where you feel them, and what else you’ve noticed.</p></div>
            <span className="assessment-language-pill">{languageName(values.inputLanguage)} · {values.inputLanguage}</span>
          </div>

          {!consent.accepted ? <p className="assessment-inline-notice">AI processing consent is required before you can submit an assessment.</p> : null}
          {submitError ? <p className="assessment-inline-error" role="alert">{submitError}</p> : null}

          <AssessmentField id="primary-symptom" label="Main symptom *" error={errors.primary} hint="Write in your own words. Avoid names or contact details.">
            <textarea aria-describedby={errors.primary ? "primary-symptom-error" : undefined} aria-invalid={Boolean(errors.primary)} id="primary-symptom" maxLength={200} onChange={(event) => updateField("primary", event.target.value)} placeholder="For example: A dry cough that gets worse in the evening" rows={3} value={values.primary} />
          </AssessmentField>

          <section className="assessment-suggestion-section" aria-label="Suggested symptoms">
            <p className="assessment-field-label">Quick add <span>Optional · select any that apply</span></p>
            <div className="assessment-symptom-chips">
              {suggestedSymptoms.map((symptom) => {
                const selected = linesFromText(values.additional).some((item) => item.toLocaleLowerCase() === symptom.toLocaleLowerCase());
                return <button aria-pressed={selected} className={`assessment-symptom-chip${selected ? " is-selected" : ""}`} key={symptom} onClick={() => toggleSuggestedSymptom(symptom)} type="button">{selected ? "✓" : "+"} {symptom}</button>;
              })}
            </div>
          </section>

          <AssessmentField id="additional-symptoms" label="Other symptoms" error={errors.additional} hint="Optional. One symptom per line, up to 20.">
            <textarea aria-describedby={errors.additional ? "additional-symptoms-error" : undefined} aria-invalid={Boolean(errors.additional)} id="additional-symptoms" maxLength={4019} onChange={(event) => updateField("additional", event.target.value)} placeholder="Add any other symptoms" rows={3} value={values.additional} />
          </AssessmentField>

          <div className="assessment-fields-grid">
            <AssessmentField id="symptom-duration" label="How long has this lasted? *" error={errors.duration} hint="Choose a suggestion or enter a duration.">
              <div className="assessment-duration-chips">{durationChoices.map((duration) => <button aria-pressed={values.duration === duration} className={values.duration === duration ? "is-selected" : ""} key={duration} onClick={() => updateField("duration", duration)} type="button">{duration}</button>)}</div>
              <input aria-describedby={errors.duration ? "symptom-duration-error" : undefined} aria-invalid={Boolean(errors.duration)} id="symptom-duration" maxLength={100} onChange={(event) => updateField("duration", event.target.value)} placeholder="Or enter another duration" value={values.duration} />
            </AssessmentField>

            <AssessmentField id="symptom-severity" label={`Overall severity *${values.severity ? ` · ${values.severity}/10` : ""}`} error={errors.severity} hint="1 is mild; 10 is the most severe.">
              <input aria-describedby={errors.severity ? "symptom-severity-error" : undefined} aria-invalid={Boolean(errors.severity)} id="symptom-severity" max={10} min={1} onChange={(event) => updateField("severity", event.target.value)} step={1} type="range" value={values.severity || "5"} />
              <span className="assessment-range-labels"><span>Mild</span><span>Moderate</span><span>Severe</span></span>
            </AssessmentField>

            <AssessmentField id="symptom-onset" label="How did it begin? *" error={errors.onset}>
              <select aria-describedby={errors.onset ? "symptom-onset-error" : undefined} aria-invalid={Boolean(errors.onset)} id="symptom-onset" onChange={(event) => updateField("onset", event.target.value)} value={values.onset}>
                <option value="">Select onset</option><option value="sudden">Suddenly</option><option value="gradual">Gradually</option><option value="unknown">I’m not sure</option>
              </select>
            </AssessmentField>

            <AssessmentField id="body-location" label="Where do you feel it?" error={errors.bodyLocation} hint="Optional.">
              <input aria-describedby={errors.bodyLocation ? "body-location-error" : undefined} aria-invalid={Boolean(errors.bodyLocation)} id="body-location" maxLength={100} onChange={(event) => updateField("bodyLocation", event.target.value)} placeholder="For example, chest or lower back" value={values.bodyLocation} />
            </AssessmentField>
          </div>

          <AssessmentField id="assessment-notes" label="Anything else you’d like to add?" error={errors.notes} hint="Optional. Relevant medicines and allergies from your saved CuraLink profile are included separately.">
            <textarea aria-describedby={errors.notes ? "assessment-notes-error" : undefined} aria-invalid={Boolean(errors.notes)} id="assessment-notes" maxLength={2000} onChange={(event) => updateField("notes", event.target.value)} placeholder="What makes it better or worse? Any other helpful context?" rows={3} value={values.notes} />
          </AssessmentField>

          <div className="assessment-step-actions">
            <button className="assessment-action-secondary" onClick={() => setStep(1)} type="button">← Back to language</button>
            <div className="assessment-submit-actions">
              <button className="assessment-action-secondary" disabled={submitting} onClick={discardDraft} type="button">Discard draft</button>
              <button className="assessment-action-primary" disabled={submitting || consentPending || !consent.accepted} type="submit">{submitting ? "Submitting…" : "Analyze symptoms"}<span aria-hidden="true">→</span></button>
            </div>
          </div>
          <p className="assessment-disclaimer"><strong>Medical disclaimer:</strong> This AI assessment provides informational guidance, not a confirmed diagnosis. For severe symptoms or an emergency, seek immediate medical care.</p>
        </form>
      )}

    </div>
  );
}
