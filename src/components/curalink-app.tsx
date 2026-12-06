"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  getErrorMessage,
  registerClinician,
  registerPatient,
  updateAiProcessingConsent,
  updateClinicianProfile,
  updatePatientProfile,
} from "@/lib/api";
import { useCurrentUser } from "@/app/providers";
import {
  clearPatientAssessmentSession,
  readActiveAssessmentId,
} from "@/lib/assessment-session";
import { AssessmentStatusPage } from "@/components/assessments/assessment-status-page";
import { SymptomAssessmentForm } from "@/components/assessments/symptom-assessment-form";
import { AiProcessingConsentPanel } from "@/components/assessments/ai-processing-consent-panel";
import { PatientAppShell } from "@/components/patient/patient-app-shell";
import type { PatientNavigationPage } from "@/components/patient/patient-app-shell";
import { PatientAssessmentHistory } from "@/components/patient/patient-assessment-history";
import { PatientDashboard } from "@/components/patient/patient-dashboard";
import { ClinicianWorkspace } from "@/components/clinician/clinician-workspace";
import { VerificationWorkspace } from "@/components/admin/verification-workspace";
import {
  getPatientFeatureTitle,
  PatientFeaturePage,
} from "@/components/patient/patient-feature-page";
import type {
  ClinicianProfile,
  ClinicianProfileUpdate,
  CurrentUser,
  PatientMedicalContext,
  PatientProfile,
  PatientProfileUpdate,
  WeeklyAvailability,
} from "@/lib/api";
import type { PatientFeature } from "@/components/patient/patient-feature-page";

type ProductRole = "patient" | "clinician";
type MedicalField = keyof PatientMedicalContext;

const medicalFields: { key: MedicalField; label: string }[] = [
  { key: "conditions", label: "Medical conditions" },
  { key: "medications", label: "Medications" },
  { key: "allergies", label: "Allergies" },
  { key: "surgeries", label: "Surgeries" },
  { key: "familyHistory", label: "Family history" },
];

const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function listFromText(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function sameStrings(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, i) => value === right[i]);
}

function medicalContext(profile: PatientProfile): PatientMedicalContext {
  const context = profile.medicalContext;
  return {
    conditions: isStringArray(context?.conditions) ? context.conditions : [],
    medications: isStringArray(context?.medications) ? context.medications : [],
    allergies: isStringArray(context?.allergies) ? context.allergies : [],
    surgeries: isStringArray(context?.surgeries) ? context.surgeries : [],
    familyHistory: isStringArray(context?.familyHistory)
      ? context.familyHistory
      : [],
  };
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

function Alert({ children, success = false }: { children: ReactNode; success?: boolean }) {
  return (
    <div
      className={`alert ${success ? "alert-success" : "alert-error"}`}
      role={success ? "status" : "alert"}
      aria-live={success ? "polite" : "assertive"}
    >
      {children}
    </div>
  );
}

function LoadingPanel({ message }: { message: string }) {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <div className="loading-mark" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}

function Avatar({ name, image }: { name: string; image?: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();

  if (image) {
    return (
      <Image
        src={image}
        alt={`${name}'s profile`}
        width={44}
        height={44}
        unoptimized
        className="avatar"
      />
    );
  }

  return (
    <span className="avatar avatar-fallback" aria-label={`${name}'s profile`}>
      {initials || "C"}
    </span>
  );
}

function AppHeader({
  user,
  image,
  onSignOut,
  signingOut,
}: {
  user: CurrentUser;
  image?: string;
  onSignOut: () => void;
  signingOut: boolean;
}) {
  return (
    <header className="topbar">
      <Link className="brand" href="/" aria-label="CuraLink home">
        <span className="brand-mark" aria-hidden="true">
          C
        </span>
        <span>CuraLink</span>
      </Link>
      <div className="account-actions">
        <div className="account-identity">
          <Avatar name={user.name} image={image ?? user.image} />
          <span className="account-copy">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </span>
        </div>
        <button
          className="button button-quiet"
          type="button"
          onClick={onSignOut}
          disabled={signingOut}
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </header>
  );
}

function AppFrame({
  user,
  image,
  onSignOut,
  signingOut,
  authError,
  children,
}: {
  user: CurrentUser;
  image?: string;
  onSignOut: () => void;
  signingOut: boolean;
  authError?: string;
  children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <AppHeader
        user={user}
        image={image}
        onSignOut={onSignOut}
        signingOut={signingOut}
      />
      <main className="main-content">
        {authError ? <Alert>{authError}</Alert> : null}
        {children}
      </main>
      <footer className="app-footer">Your health information, in your hands.</footer>
    </div>
  );
}

function SignInScreen({
  pending,
  error,
  onSignIn,
}: {
  pending: boolean;
  error: string;
  onSignIn: () => void;
}) {
  return (
    <div className="public-page">
      <header className="landing-topbar">
        <Link className="brand" href="/" aria-label="CuraLink home">
          <span className="brand-mark" aria-hidden="true">+</span>
          <span>CuraLink</span>
        </Link>
        <nav className="landing-nav" aria-label="Main navigation">
          <a href="#features">Features</a>
          <a href="#roles">For patients</a>
          <a href="#roles">For clinicians</a>
        </nav>
        <div className="landing-actions">
          <button
            className="button button-secondary"
            type="button"
            onClick={onSignIn}
            disabled={pending}
          >
            Sign in
          </button>
          <button
            className="button button-primary"
            type="button"
            onClick={onSignIn}
            disabled={pending}
          >
            Get started
          </button>
        </div>
      </header>

      <main className="landing-content">
        <section className="hero-grid" aria-labelledby="landing-title">
          <div className="hero-card">
            <span className="design-label">A more connected care experience</span>
            <h1 id="landing-title">Your health story, all in one place.</h1>
            <p>
              Keep your health profile and care-practice information together
              in one straightforward, secure place.
            </p>
            {error ? <Alert>{error}</Alert> : null}
            <div className="hero-actions">
              <button
                className="button button-primary"
                type="button"
                onClick={onSignIn}
                disabled={pending}
              >
                {pending ? "Connecting to Google…" : "Continue with Google"}
                <span aria-hidden="true">→</span>
              </button>
              <a className="text-button" href="#roles">Explore CuraLink</a>
            </div>
            <p className="small-muted">
              Secure Google sign-in. No separate CuraLink password.
            </p>
          </div>

          <aside className="hero-feature" aria-label="CuraLink highlights">
            <div className="feature-highlight">
              <span className="design-label">Made for your care journey</span>
              <h2>One thoughtful space for patients and clinicians.</h2>
              <p>
                Keep profile details, health context, and professional
                information organized in one place.
              </p>
            </div>
            <div className="highlight-grid">
              <div className="highlight-tile">
                <span className="highlight-symbol" aria-hidden="true">+</span>
                <strong>Personal health context</strong>
                <span>Details you choose to add</span>
              </div>
              <div className="highlight-tile highlight-tile-cyan">
                <span className="highlight-symbol" aria-hidden="true">✓</span>
                <strong>Clinician profiles</strong>
                <span>Professional details and availability</span>
              </div>
            </div>
          </aside>
        </section>

        <section className="landing-section" id="roles" aria-labelledby="roles-title">
          <div className="landing-section-heading">
            <div>
              <p className="eyebrow">Designed for both sides of care</p>
              <h2 id="roles-title">A profile that fits your role.</h2>
            </div>
          </div>
          <div className="landing-role-grid">
            <article className="landing-role-card patient-card">
              <span className="design-label">For patients</span>
              <h3>Your health profile, organized.</h3>
              <p>
                Keep your locale, region, and optional medical context together
                and update them whenever you need.
              </p>
              <button
                className="button button-secondary"
                type="button"
                onClick={onSignIn}
                disabled={pending}
              >
                Get started <span aria-hidden="true">→</span>
              </button>
            </article>
            <article className="landing-role-card clinician-card">
              <span className="design-label">For clinicians</span>
              <h3>Your professional details, in one workspace.</h3>
              <p>
                Set up your specialty, credentials, biography, and weekly
                availability in a dedicated clinician profile.
              </p>
              <button
                className="button button-primary"
                type="button"
                onClick={onSignIn}
                disabled={pending}
              >
                Get started <span aria-hidden="true">→</span>
              </button>
            </article>
          </div>
        </section>

        <section className="landing-section" id="features" aria-labelledby="features-title">
          <p className="eyebrow">Simple by design</p>
          <h2 id="features-title">A clear foundation for care.</h2>
          <div className="capability-grid">
            <article className="capability-card">
              <span className="capability-mark" aria-hidden="true">01</span>
              <h3>One secure sign-in</h3>
              <p>Use your Google account to access your CuraLink profile.</p>
            </article>
            <article className="capability-card">
              <span className="capability-mark capability-coral" aria-hidden="true">02</span>
              <h3>Health context, your choice</h3>
              <p>Add or update optional health details in your patient profile.</p>
            </article>
            <article className="capability-card">
              <span className="capability-mark capability-lavender" aria-hidden="true">03</span>
              <h3>Clinician profile setup</h3>
              <p>Manage professional details and weekly availability.</p>
            </article>
            <article className="capability-card">
              <span className="capability-mark capability-cyan" aria-hidden="true">04</span>
              <h3>Profile updates</h3>
              <p>Keep personal and professional profile details current.</p>
            </article>
          </div>
        </section>

        <aside className="medical-disclaimer">
          <strong>Health information:</strong> CuraLink profile tools do not
          replace professional medical advice, diagnosis, or emergency care.
        </aside>
      </main>
      <footer className="landing-footer">
        <span>CuraLink</span>
        <span>Your health information, in your hands.</span>
      </footer>
    </div>
  );
}

function RoleSelection({
  onSelect,
}: {
  onSelect: (role: ProductRole) => void;
}) {
  return (
    <section className="content-narrow setup-page">
      <p className="eyebrow">Account setup · step 1 of 2</p>
      <h1>How will you use CuraLink?</h1>
      <p className="lead">
        Choose the profile that best describes you. This choice is saved when
        you complete registration.
      </p>
      <div className="role-options">
        <button
          className="role-option role-option-patient"
          type="button"
          onClick={() => onSelect("patient")}
        >
          <span className="role-icon" aria-hidden="true">P</span>
          <span>
            <strong>I am a patient</strong>
            <span>Manage your personal care profile and health context.</span>
          </span>
          <span className="role-arrow" aria-hidden="true">→</span>
        </button>
        <button
          className="role-option role-option-clinician"
          type="button"
          onClick={() => onSelect("clinician")}
        >
          <span className="role-icon" aria-hidden="true">C</span>
          <span>
            <strong>I am a clinician</strong>
            <span>Set up your professional profile and availability.</span>
          </span>
          <span className="role-arrow" aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  );
}

function RegistrationLayout({
  title,
  description,
  error,
  pending,
  onBack,
  onSubmit,
  children,
}: {
  title: string;
  description: string;
  error: string;
  pending: boolean;
  onBack: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children?: ReactNode;
}) {
  return (
    <section className="content-narrow setup-page">
      <button className="text-button back-link" type="button" onClick={onBack}>
        ← Back to role selection
      </button>
      <p className="eyebrow">Account setup · step 2 of 2</p>
      <h1>{title}</h1>
      <p className="lead">{description}</p>
      {error ? <Alert>{error}</Alert> : null}
      <form className="panel form-panel" onSubmit={onSubmit}>
        {children}
        <button
          className="button button-primary"
          type="submit"
          disabled={pending}
        >
          {pending ? "Registering…" : "Complete registration"}
        </button>
      </form>
    </section>
  );
}

interface ClinicianRegistrationForm {
  displayName: string;
  qualification: string;
  specialty: string;
  licenseType: string;
  licenseNumber: string;
  licenseJurisdiction: string;
  experienceYears: string;
  clinicName: string;
  clinicAddress: string;
  contactPhone: string;
}

function ClinicianRegistrationFields({
  value,
  onChange,
}: {
  value: ClinicianRegistrationForm;
  onChange: (field: keyof ClinicianRegistrationForm, value: string) => void;
}) {
  return (
    <>
      <Field label="Full legal name">
        <input
          autoComplete="name"
          maxLength={100}
          minLength={2}
          name="displayName"
          onChange={(event) => onChange("displayName", event.target.value)}
          required
          value={value.displayName}
        />
      </Field>
      <Field label="Medical qualification">
        <input maxLength={200} minLength={2} name="qualification" onChange={(event) => onChange("qualification", event.target.value)} required value={value.qualification} />
      </Field>
      <Field label="Specialty">
        <input
          maxLength={100}
          minLength={2}
          name="specialty"
          onChange={(event) => onChange("specialty", event.target.value)}
          required
          value={value.specialty}
        />
      </Field>
      <Field label="License type">
        <input
          name="licenseType"
          onChange={(event) => onChange("licenseType", event.target.value)}
          required
          value={value.licenseType}
        />
      </Field>
      <Field label="License number">
        <input
          name="licenseNumber"
          onChange={(event) => onChange("licenseNumber", event.target.value)}
          required
          value={value.licenseNumber}
        />
      </Field>
      <Field label="License jurisdiction">
        <input
          name="licenseJurisdiction"
          onChange={(event) =>
            onChange("licenseJurisdiction", event.target.value)
          }
          required
          value={value.licenseJurisdiction}
        />
      </Field>
      <Field label="Years of experience"><input max="80" min="0" name="experienceYears" onChange={(event) => onChange("experienceYears", event.target.value)} type="number" value={value.experienceYears} /></Field>
      <Field label="Clinic or hospital"><input maxLength={200} name="clinicName" onChange={(event) => onChange("clinicName", event.target.value)} value={value.clinicName} /></Field>
      <Field label="Clinic address"><input maxLength={500} name="clinicAddress" onChange={(event) => onChange("clinicAddress", event.target.value)} value={value.clinicAddress} /></Field>
      <Field label="Contact phone"><input autoComplete="tel" maxLength={40} name="contactPhone" onChange={(event) => onChange("contactPhone", event.target.value)} value={value.contactPhone} /></Field>
    </>
  );
}

function ClinicianDashboard({
  user,
  profile,
  onEdit,
  successMessage,
}: {
  user: CurrentUser;
  profile: ClinicianProfile;
  onEdit: () => void;
  successMessage: string;
}) {
  return (
    <section className="dashboard">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Professional profile</p>
          <h1>Welcome, {profile.displayName || user.name}</h1>
          <p className="lead">Manage your professional profile.</p>
        </div>
        <div className="status-group">
          <StatusBadge status={profile.completionStatus} label="Profile" />
          <StatusBadge status={profile.verificationStatus} label="Verification" />
        </div>
      </div>
      {successMessage ? <Alert success>{successMessage}</Alert> : null}
      <section className="panel">
        <div className="section-heading">
          <div>
            <h2>Professional profile</h2>
            <p>
              Profile completion and credential verification are separate
              statuses.
            </p>
          </div>
          <div className="form-actions">
            <Link className="button button-primary" href="/clinician/dashboard">
              Open clinician workspace
            </Link>
            <button className="button button-secondary" onClick={onEdit} type="button">
              Edit profile
            </button>
          </div>
        </div>
        <dl className="details-grid">
          <Detail label="Display name" value={profile.displayName} />
          <Detail label="Specialty" value={profile.specialty} />
          <Detail label="License type" value={profile.licenseType} />
          <Detail label="License number" value={profile.licenseNumber} />
          <Detail label="License jurisdiction" value={profile.licenseJurisdiction} />
          <Detail
            label="Experience"
            value={
              profile.experienceYears === undefined
                ? undefined
                : `${profile.experienceYears} years`
            }
          />
          <Detail
            label="Consultation fee"
            value={
              profile.feeMinor === undefined
                ? undefined
                : `${profile.feeMinor.toLocaleString()} ${profile.currency} minor units`
            }
          />
        </dl>
        <div className="bio-block">
          <h3>Biography</h3>
          <p>{profile.bio?.trim() || "No biography added."}</p>
        </div>
      </section>
      <section className="panel">
        <div className="section-heading">
          <div>
            <h2>Weekly availability</h2>
            <p>Hours you have added to your professional profile.</p>
          </div>
        </div>
        {profile.weeklyAvailability.length === 0 ? (
          <p className="empty-state">No availability has been added.</p>
        ) : (
          <ul className="availability-list">
            {profile.weeklyAvailability.map((slot, index) => (
              <li key={`${slot.weekday}-${slot.startTime}-${index}`}>
                <strong>{weekdays[slot.weekday] ?? "Day not set"}</strong>
                <span>
                  {slot.startTime}–{slot.endTime} · {slot.timezone} ·{" "}
                  {slot.slotDurationMinutes}-minute slots
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}

function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <span className={`status-badge status-${status}`}>
      <span>{label}</span>
      <strong>{status}</strong>
    </span>
  );
}

function Detail({ label, value }: { label: string; value?: string }) {
  return (
    <div className="detail">
      <dt>{label}</dt>
      <dd>{value?.trim() || <span className="not-set">Not set</span>}</dd>
    </div>
  );
}

function PatientProfileEditor({
  profile,
  onCancel,
  onSave,
  consent,
  consentPending,
  consentError,
  onConsentChange,
}: {
  profile: PatientProfile;
  onCancel: () => void;
  onSave: (update: PatientProfileUpdate) => Promise<void>;
  consent: CurrentUser["aiProcessingConsent"];
  consentPending: boolean;
  consentError: string;
  onConsentChange: (accepted: boolean) => void;
}) {
  const initialContext = useMemo(() => medicalContext(profile), [profile]);
  const initialLocale = profile.locale ?? "";
  const initialRegion = profile.region ?? "";
  const [locale, setLocale] = useState(initialLocale);
  const [region, setRegion] = useState(initialRegion);
  const [contextText, setContextText] = useState<Record<MedicalField, string>>(
    () => ({
      conditions: initialContext.conditions.join("\n"),
      medications: initialContext.medications.join("\n"),
      allergies: initialContext.allergies.join("\n"),
      surgeries: initialContext.surgeries.join("\n"),
      familyHistory: initialContext.familyHistory.join("\n"),
    }),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const changedContext = medicalFields.some(
    ({ key }) =>
      !sameStrings(listFromText(contextText[key]), initialContext[key]),
  );
  const hasChanges =
    locale.trim() !== initialLocale ||
    region.trim() !== initialRegion ||
    changedContext;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const update: PatientProfileUpdate = {};
    const cleanLocale = locale.trim();
    const cleanRegion = region.trim();

    if (cleanLocale !== initialLocale) {
      if (cleanLocale.length < 2 || cleanLocale.length > 20) {
        setError("Locale must be between 2 and 20 characters.");
        return;
      }
      update.locale = cleanLocale;
    }

    if (cleanRegion !== initialRegion) {
      if (cleanRegion.length > 100) {
        setError("Region must be 100 characters or fewer.");
        return;
      }
      update.region = cleanRegion;
    }

    const medicalUpdate: Partial<PatientMedicalContext> = {};
    for (const { key, label } of medicalFields) {
      const values = listFromText(contextText[key]);
      if (values.length > 50 || values.some((value) => value.length > 200)) {
        setError(`${label} allows up to 50 entries of 200 characters each.`);
        return;
      }
      if (!sameStrings(values, initialContext[key])) {
        medicalUpdate[key] = values;
      }
    }
    if (Object.keys(medicalUpdate).length > 0) {
      update.medicalContext = medicalUpdate;
    }

    if (Object.keys(update).length === 0) {
      setError("Make a change before saving.");
      return;
    }

    setSaving(true);
    try {
      await onSave(update);
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="patient-profile-settings content-narrow">
    <section>
      <button className="text-button back-link" type="button" onClick={onCancel}>
        ← Back to dashboard
      </button>
      <p className="eyebrow">Patient profile</p>
      <h1>Edit your profile</h1>
      <p className="lead">
        Locale and region determine profile completion. Medical context is
        optional. Leave fields you have not changed untouched.
      </p>
      {error ? <Alert>{error}</Alert> : null}
      <form className="panel form-panel" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Locale" hint="For example, en-IN. Required for completion.">
            <input
              maxLength={20}
              minLength={2}
              name="locale"
              onChange={(event) => setLocale(event.target.value)}
              placeholder="en-IN"
              value={locale}
            />
          </Field>
          <Field label="Region" hint="Optional. Clear this field to remove your region.">
            <input
              maxLength={100}
              name="region"
              onChange={(event) => setRegion(event.target.value)}
              placeholder="Your region"
              value={region}
            />
          </Field>
        </div>
        <div className="form-divider">
          <h2>Medical context</h2>
          <p>Optional. Add one item per line; leave unchanged fields alone.</p>
        </div>
        <div className="form-grid">
          {medicalFields.map(({ key, label }) => (
            <Field key={key} label={label} hint="One item per line; up to 50 items.">
              <textarea
                maxLength={10050}
                name={key}
                onChange={(event) =>
                  setContextText((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
                rows={3}
                value={contextText[key]}
              />
            </Field>
          ))}
        </div>
        <div className="form-actions">
          <button
            className="button button-primary"
            disabled={saving || !hasChanges}
            type="submit"
          >
            {saving ? "Saving…" : "Save profile"}
          </button>
          <button
            className="button button-secondary"
            disabled={saving}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
        </div>
      </form>
    </section>
    <section className="patient-privacy-settings">
      <p className="eyebrow">Privacy and preferences</p>
      <h2>AI assessment consent</h2>
      <p className="lead">Choose whether CuraLink may process your symptom assessments with its AI service.</p>
      <AiProcessingConsentPanel consent={consent} pending={consentPending} error={consentError} onChange={onConsentChange} />
    </section>
    </div>
  );
}

interface AvailabilityDraft {
  weekday: string;
  startTime: string;
  endTime: string;
  timezone: string;
  slotDurationMinutes: string;
  effectiveFrom?: string;
  effectiveUntil?: string;
}

function availabilityDraft(slot: WeeklyAvailability): AvailabilityDraft {
  return {
    weekday: String(slot.weekday),
    startTime: slot.startTime,
    endTime: slot.endTime,
    timezone: slot.timezone,
    slotDurationMinutes: String(slot.slotDurationMinutes),
    effectiveFrom: slot.effectiveFrom,
    effectiveUntil: slot.effectiveUntil,
  };
}

function availabilityHasValues(slot: AvailabilityDraft): boolean {
  return Boolean(
    slot.weekday ||
      slot.startTime ||
      slot.endTime ||
      slot.timezone ||
      slot.slotDurationMinutes,
  );
}

function ClinicianProfileEditor({
  profile,
  onCancel,
  onSave,
}: {
  profile: ClinicianProfile;
  onCancel: () => void;
  onSave: (update: ClinicianProfileUpdate) => Promise<void>;
}) {
  const initial = useMemo(
    () => ({
      displayName: profile.displayName,
      specialty: profile.specialty,
      experienceYears:
        profile.experienceYears === undefined
          ? ""
          : String(profile.experienceYears),
      bio: profile.bio ?? "",
      feeMinor: profile.feeMinor === undefined ? "" : String(profile.feeMinor),
      currency: profile.currency,
    }),
    [profile],
  );
  const initialAvailability = useMemo(
    () => profile.weeklyAvailability.map(availabilityDraft),
    [profile.weeklyAvailability],
  );
  const [form, setForm] = useState(initial);
  const [availability, setAvailability] = useState(initialAvailability);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const availabilityChanged =
    JSON.stringify(availability) !== JSON.stringify(initialAvailability);
  const formChanged =
    form.displayName !== initial.displayName ||
    form.specialty !== initial.specialty ||
    form.experienceYears !== initial.experienceYears ||
    form.bio !== initial.bio ||
    form.feeMinor !== initial.feeMinor ||
    form.currency !== initial.currency;
  const hasChanges = formChanged || availabilityChanged;

  function changeForm(field: keyof typeof initial, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function changeAvailability(
    index: number,
    field: keyof AvailabilityDraft,
    value: string,
  ) {
    setAvailability((current) =>
      current.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, [field]: value } : slot,
      ),
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const update: ClinicianProfileUpdate = {};
    const displayName = form.displayName.trim();
    const specialty = form.specialty.trim();
    if (displayName.length < 2 || displayName.length > 100) {
      setError("Display name must be between 2 and 100 characters.");
      return;
    }
    if (specialty.length < 2 || specialty.length > 100) {
      setError("Specialty must be between 2 and 100 characters.");
      return;
    }
    if (displayName !== initial.displayName) {
      update.displayName = displayName;
    }
    if (specialty !== initial.specialty) {
      update.specialty = specialty;
    }

    if (form.experienceYears !== initial.experienceYears) {
      if (form.experienceYears.trim() === "" && initial.experienceYears !== "") {
        setError("Enter 0 instead of clearing experience; the current API does not support removing it.");
        return;
      }
      const years = Number(form.experienceYears);
      if (!Number.isInteger(years) || years < 0 || years > 80) {
        setError("Experience must be a whole number from 0 to 80.");
        return;
      }
      update.experienceYears = years;
    }

    if (form.bio !== initial.bio) {
      if (form.bio.trim().length > 2000) {
        setError("Biography must be 2,000 characters or fewer.");
        return;
      }
      update.bio = form.bio.trim();
    }

    if (form.feeMinor !== initial.feeMinor) {
      if (form.feeMinor.trim() === "" && initial.feeMinor !== "") {
        setError("Enter 0 instead of clearing the fee; the current API does not support removing it.");
        return;
      }
      const feeMinor = Number(form.feeMinor);
      if (!Number.isInteger(feeMinor) || feeMinor < 0) {
        setError("Consultation fee must be a non-negative whole number.");
        return;
      }
      update.feeMinor = feeMinor;
    }

    const currency = form.currency.trim().toUpperCase();
    if (currency.length !== 3) {
      setError("Currency must be a three-letter code.");
      return;
    }
    if (currency !== initial.currency) {
      update.currency = currency;
    }

    const rows = availability.filter(availabilityHasValues);
    if (rows.length > 14) {
      setError("You can add up to 14 weekly availability entries.");
      return;
    }
    const incompleteRow = rows.some(
      (slot) =>
        !slot.weekday ||
        !slot.startTime ||
        !slot.endTime ||
        !slot.timezone.trim() ||
        !slot.slotDurationMinutes,
    );
    if (incompleteRow) {
      setError("Complete each availability entry or remove the empty row.");
      return;
    }

    const weeklyAvailability: WeeklyAvailability[] = rows.map((slot) => ({
      weekday: Number(slot.weekday),
      startTime: slot.startTime,
      endTime: slot.endTime,
      timezone: slot.timezone.trim(),
      slotDurationMinutes: Number(slot.slotDurationMinutes),
      ...(slot.effectiveFrom ? { effectiveFrom: slot.effectiveFrom } : {}),
      ...(slot.effectiveUntil ? { effectiveUntil: slot.effectiveUntil } : {}),
    }));

    if (weeklyAvailability.length !== rows.length) {
      setError("Availability entries are invalid.");
      return;
    }
    for (const slot of weeklyAvailability) {
      if (
        slot.weekday < 0 ||
        slot.weekday > 6 ||
        slot.startTime >= slot.endTime ||
        !Number.isInteger(slot.slotDurationMinutes) ||
        slot.slotDurationMinutes < 1 ||
        slot.slotDurationMinutes > 240
      ) {
        setError("Check each availability day, time range, and slot duration.");
        return;
      }
    }

    const cleanedAvailability = rows.map((slot) => ({
      ...slot,
      weekday: String(Number(slot.weekday)),
      timezone: slot.timezone.trim(),
      slotDurationMinutes: String(Number(slot.slotDurationMinutes)),
    }));
    if (
      JSON.stringify(cleanedAvailability) !==
      JSON.stringify(initialAvailability)
    ) {
      update.weeklyAvailability = weeklyAvailability;
    }

    if (Object.keys(update).length === 0) {
      setError("Make a change before saving.");
      return;
    }

    setSaving(true);
    try {
      await onSave(update);
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="content-narrow">
      <button className="text-button back-link" type="button" onClick={onCancel}>
        ← Back to dashboard
      </button>
      <p className="eyebrow">Clinician profile</p>
      <h1>Edit your profile</h1>
      <p className="lead">
        Credential and verification details are protected and cannot be changed
        here.
      </p>
      {error ? <Alert>{error}</Alert> : null}
      <form className="panel form-panel" onSubmit={submit}>
        <div className="form-grid">
          <Field label="Display name">
            <input
              maxLength={100}
              minLength={2}
              onChange={(event) => changeForm("displayName", event.target.value)}
              required
              value={form.displayName}
            />
          </Field>
          <Field label="Specialty">
            <input
              maxLength={100}
              minLength={2}
              onChange={(event) => changeForm("specialty", event.target.value)}
              required
              value={form.specialty}
            />
          </Field>
          <Field label="Experience in years">
            <input
              max={80}
              min={0}
              onChange={(event) =>
                changeForm("experienceYears", event.target.value)
              }
              type="number"
              value={form.experienceYears}
            />
          </Field>
          <Field label="Consultation fee (minor currency units)">
            <input
              min={0}
              onChange={(event) => changeForm("feeMinor", event.target.value)}
              type="number"
              value={form.feeMinor}
            />
          </Field>
          <Field label="Currency">
            <input
              maxLength={3}
              minLength={3}
              onChange={(event) => changeForm("currency", event.target.value)}
              value={form.currency}
            />
          </Field>
          <Field label="Biography">
            <textarea
              maxLength={2000}
              onChange={(event) => changeForm("bio", event.target.value)}
              rows={5}
              value={form.bio}
            />
          </Field>
        </div>
        <div className="form-divider">
          <div className="section-heading">
            <div>
              <h2>Weekly availability</h2>
              <p>Choose a day, time range, timezone, and slot length.</p>
            </div>
            <button
              className="button button-secondary"
              disabled={availability.length >= 14}
              onClick={() =>
                setAvailability((current) => [
                  ...current,
                  {
                    weekday: "",
                    startTime: "",
                    endTime: "",
                    timezone: "",
                    slotDurationMinutes: "",
                  },
                ])
              }
              type="button"
            >
              Add hours
            </button>
          </div>
        </div>
        {availability.length === 0 ? (
          <p className="empty-state">No availability added.</p>
        ) : (
          <div className="availability-editor">
            {availability.map((slot, index) => (
              <fieldset className="availability-row" key={index}>
                <legend>Availability {index + 1}</legend>
                <Field label="Day">
                  <select
                    onChange={(event) =>
                      changeAvailability(index, "weekday", event.target.value)
                    }
                    value={slot.weekday}
                  >
                    <option value="">Select a day</option>
                    {weekdays.map((day, weekday) => (
                      <option key={day} value={weekday}>
                        {day}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Start time">
                  <input
                    onChange={(event) =>
                      changeAvailability(index, "startTime", event.target.value)
                    }
                    type="time"
                    value={slot.startTime}
                  />
                </Field>
                <Field label="End time">
                  <input
                    onChange={(event) =>
                      changeAvailability(index, "endTime", event.target.value)
                    }
                    type="time"
                    value={slot.endTime}
                  />
                </Field>
                <Field label="Timezone">
                  <input
                    onChange={(event) =>
                      changeAvailability(index, "timezone", event.target.value)
                    }
                    placeholder="e.g. Asia/Kolkata"
                    value={slot.timezone}
                  />
                </Field>
                <Field label="Slot duration in minutes">
                  <input
                    max={240}
                    min={1}
                    onChange={(event) =>
                      changeAvailability(
                        index,
                        "slotDurationMinutes",
                        event.target.value,
                      )
                    }
                    type="number"
                    value={slot.slotDurationMinutes}
                  />
                </Field>
                <button
                  className="text-button remove-slot"
                  onClick={() =>
                    setAvailability((current) =>
                      current.filter((_, slotIndex) => slotIndex !== index),
                    )
                  }
                  type="button"
                >
                  Remove this entry
                </button>
              </fieldset>
            ))}
          </div>
        )}
        <section className="protected-fields" aria-label="Protected information">
          <h2>Protected credential information</h2>
          <p>
            License type, number, jurisdiction, verification status, approval
            details, role, account status, and profile completion are managed by
            CuraLink and are not editable here.
          </p>
        </section>
        <div className="form-actions">
          <button
            className="button button-primary"
            disabled={saving || !hasChanges}
            type="submit"
          >
            {saving ? "Saving…" : "Save profile"}
          </button>
          <button
            className="button button-secondary"
            disabled={saving}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

function MissingProfile({ role }: { role: ProductRole }) {
  return (
    <section className="content-narrow">
      <p className="eyebrow">{role === "patient" ? "Patient" : "Clinician"} profile</p>
      <h1>Your profile is not available yet</h1>
      <p className="lead">
        CuraLink could not find a profile for this account. Refresh the page to
        try again.
      </p>
    </section>
  );
}

type CuraLinkAppView =
  | "dashboard"
  | "reviewer"
  | "clinician-section"
  | "assessment-form"
  | "assessment-result"
  | "patient-feature"
  | "profile";

export default function CuraLinkApp({
  view = "dashboard",
  assessmentId = "",
  feature,
  clinicianSection = "dashboard",
}: {
  view?: CuraLinkAppView;
  assessmentId?: string;
  feature?: PatientFeature;
  clinicianSection?:
    | "dashboard"
    | "patients"
    | "patient-profile"
    | "assessment-reviews"
    | "messages"
    | "medical-records"
    | "notifications"
    | "appointments"
    | "profile"
    | "settings";
}) {
  const { data: session, status: sessionStatus } = useSession();
  const {
    currentUser,
    loadingUser,
    accountError,
    refreshCurrentUser,
    updateCurrentUser,
  } = useCurrentUser();
  const router = useRouter();
  const [signInPending, setSignInPending] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState("");
  const [selectedRole, setSelectedRole] = useState<ProductRole | null>(null);
  const [registrationError, setRegistrationError] = useState("");
  const [registering, setRegistering] = useState(false);
  const [clinicianRegistration, setClinicianRegistration] =
    useState<ClinicianRegistrationForm>({
      displayName: "",
      qualification: "",
      specialty: "",
      licenseType: "",
      licenseNumber: "",
      licenseJurisdiction: "",
      experienceYears: "",
      clinicName: "",
      clinicAddress: "",
      contactPhone: "",
    });
  const [editing, setEditing] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [consentPending, setConsentPending] = useState(false);
  const [consentError, setConsentError] = useState("");
  const [activeAssessmentId, setActiveAssessmentId] = useState<string | null>(
    null,
  );
  const lastPatientUserId = useRef<string | null>(null);

  useEffect(() => {
    if (sessionStatus === "unauthenticated") {
      if (lastPatientUserId.current) {
        clearPatientAssessmentSession(lastPatientUserId.current);
        lastPatientUserId.current = null;
      }
      setActiveAssessmentId(null);
    }
  }, [sessionStatus]);

  useEffect(() => {
    if (currentUser?.role === "patient") {
      lastPatientUserId.current = currentUser.id;
      setActiveAssessmentId(readActiveAssessmentId(currentUser.id));
    } else {
      setActiveAssessmentId(null);
    }
  }, [currentUser?.id, currentUser?.role]);

  async function beginSignIn() {
    setSignInPending(true);
    setAuthError("");
    try {
      await signIn("google", { callbackUrl: "/" });
    } catch (error) {
      setAuthError(getErrorMessage(error));
      setSignInPending(false);
    }
  }

  async function beginSignOut() {
    setSigningOut(true);
    setAuthError("");
    if (currentUser?.role === "patient") {
      clearPatientAssessmentSession(currentUser.id);
      lastPatientUserId.current = null;
      setActiveAssessmentId(null);
    }
    try {
      await signOut({ callbackUrl: "/" });
    } catch (error) {
      setAuthError(getErrorMessage(error));
      setSigningOut(false);
    }
  }

  function selectRole(role: ProductRole) {
    setSelectedRole(role);
    setRegistrationError("");
  }

  function returnToRoleSelection() {
    setSelectedRole(null);
    setRegistrationError("");
    setClinicianRegistration({
      displayName: "",
      qualification: "",
      specialty: "",
      licenseType: "",
      licenseNumber: "",
      licenseJurisdiction: "",
      experienceYears: "",
      clinicName: "",
      clinicAddress: "",
      contactPhone: "",
    });
  }

  async function submitPatientRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRegistering(true);
    setRegistrationError("");
    try {
      await registerPatient();
      await refreshCurrentUser();
      setSelectedRole(null);
    } catch (error) {
      setRegistrationError(getErrorMessage(error));
    } finally {
      setRegistering(false);
    }
  }

  async function submitClinicianRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanFields: ClinicianRegistrationForm = {
      displayName: clinicianRegistration.displayName.trim(),
      qualification: clinicianRegistration.qualification.trim(),
      specialty: clinicianRegistration.specialty.trim(),
      licenseType: clinicianRegistration.licenseType.trim(),
      licenseNumber: clinicianRegistration.licenseNumber.trim(),
      licenseJurisdiction: clinicianRegistration.licenseJurisdiction.trim(),
      experienceYears: clinicianRegistration.experienceYears.trim(),
      clinicName: clinicianRegistration.clinicName.trim(),
      clinicAddress: clinicianRegistration.clinicAddress.trim(),
      contactPhone: clinicianRegistration.contactPhone.trim(),
    };
    const missingField = [cleanFields.displayName, cleanFields.qualification, cleanFields.specialty, cleanFields.licenseType, cleanFields.licenseNumber, cleanFields.licenseJurisdiction].some((value) => !value);
    if (missingField) {
      setRegistrationError("Complete all required clinician registration fields.");
      return;
    }
    if (
      cleanFields.displayName.length < 2 ||
      cleanFields.specialty.length < 2
    ) {
      setRegistrationError(
        "Display name and specialty must each be at least 2 characters.",
      );
      return;
    }

    setRegistering(true);
    setRegistrationError("");
    try {
      const { experienceYears, ...details } = cleanFields;
      await registerClinician({ ...details, ...(experienceYears ? { experienceYears: Number(experienceYears) } : {}) });
      await refreshCurrentUser();
      setSelectedRole(null);
    } catch (error) {
      setRegistrationError(getErrorMessage(error));
    } finally {
      setRegistering(false);
    }
  }

  async function savePatientProfile(update: PatientProfileUpdate) {
    setSuccessMessage("");
    await updatePatientProfile(update);
    await refreshCurrentUser();
    setEditing(false);
    setSuccessMessage("Your profile has been updated.");
    if (view === "profile") {
      router.push("/");
    }
  }

  async function saveClinicianProfile(update: ClinicianProfileUpdate) {
    setSuccessMessage("");
    await updateClinicianProfile(update);
    await refreshCurrentUser();
    setEditing(false);
    setSuccessMessage("Your profile has been updated.");
  }

  async function saveAiProcessingConsent(accepted: boolean) {
    setConsentPending(true);
    setConsentError("");
    try {
      const aiProcessingConsent = await updateAiProcessingConsent(accepted);
      updateCurrentUser((user) => ({ ...user, aiProcessingConsent }));
      await refreshCurrentUser();
    } catch (error) {
      setConsentError(getErrorMessage(error));
    } finally {
      setConsentPending(false);
    }
  }

  if (sessionStatus === "loading") {
    return (
      <main className="centered-page">
        <LoadingPanel message="Checking your sign-in…" />
      </main>
    );
  }

  if (sessionStatus === "unauthenticated") {
    return (
      <SignInScreen
        pending={signInPending}
        error={authError}
        onSignIn={() => void beginSignIn()}
      />
    );
  }

  if (loadingUser && !currentUser) {
    return (
      <main className="centered-page">
        <LoadingPanel message="Loading your CuraLink profile…" />
      </main>
    );
  }

  if (!currentUser) {
    return (
      <main className="centered-page">
        <section className="panel message-panel">
          <p className="eyebrow">CuraLink</p>
          <h1>We could not load your account</h1>
          <Alert>{accountError || "Please try again."}</Alert>
          <button
            className="button button-primary"
            onClick={() => void refreshCurrentUser().catch(() => undefined)}
            type="button"
          >
            Try again
          </button>
          <button
            className="text-button"
            onClick={() => void beginSignOut()}
            type="button"
          >
            Sign out
          </button>
        </section>
      </main>
    );
  }

  const signedInImage = session?.user?.image ?? currentUser.image;
  const frameProps = {
    user: currentUser,
    image: signedInImage,
    onSignOut: () => void beginSignOut(),
    signingOut,
    authError,
  };

  if (currentUser.role === "unassigned") {
    return (
      <AppFrame {...frameProps}>
        {selectedRole ? (
          selectedRole === "patient" ? (
            <RegistrationLayout
              title="Patient registration"
              description="Create your patient profile to keep your care details organized."
              error={registrationError}
              pending={registering}
              onBack={returnToRoleSelection}
              onSubmit={(event) => void submitPatientRegistration(event)}
            />
          ) : (
            <RegistrationLayout
              title="Clinician registration"
              description="Enter your professional details to create a clinician profile. New clinician profiles remain pending verification."
              error={registrationError}
              pending={registering}
              onBack={returnToRoleSelection}
              onSubmit={(event) => void submitClinicianRegistration(event)}
            >
              <ClinicianRegistrationFields
                value={clinicianRegistration}
                onChange={(field, value) =>
                  setClinicianRegistration((current) => ({
                    ...current,
                    [field]: value,
                  }))
                }
              />
              <p className="small-muted">
                Verification status starts as pending and is managed by CuraLink.
              </p>
            </RegistrationLayout>
          )
        ) : (
          <RoleSelection onSelect={(role) => void selectRole(role)} />
        )}
      </AppFrame>
    );
  }

  if (currentUser.onboardingStatus !== "complete") {
    return (
      <AppFrame {...frameProps}>
        <section className="content-narrow">
          <p className="eyebrow">Account setup</p>
          <h1>Your account setup is incomplete</h1>
          <p className="lead">
            CuraLink could not resume registration for this already-assigned
            role. Refresh your account information or sign out and try again.
          </p>
          <button
            className="button button-primary"
            onClick={() => void refreshCurrentUser().catch(() => undefined)}
            type="button"
          >
            Refresh account
          </button>
        </section>
      </AppFrame>
    );
  }

  if (view === "clinician-section" && currentUser.role !== "clinician") {
    return (
      <AppFrame {...frameProps}>
        <section className="content-narrow">
          <p className="eyebrow">Clinician workspace</p>
          <h1>This page is for clinician accounts</h1>
          <p className="lead">
            Sign in with a clinician account to use the clinician workspace.
          </p>
          <Link className="button button-secondary" href="/">
            Return to dashboard
          </Link>
        </section>
      </AppFrame>
    );
  }

  if (
    view !== "dashboard" &&
    view !== "clinician-section" &&
    view !== "profile" &&
    currentUser.role !== "patient"
  ) {
    return (
      <AppFrame {...frameProps}>
        <section className="content-narrow">
          <p className="eyebrow">Patient workspace</p>
          <h1>This page is for patient accounts</h1>
          <p className="lead">
            Sign in with a patient account to use the patient workspace.
          </p>
          <Link className="button button-secondary" href="/">
            Return to dashboard
          </Link>
        </section>
      </AppFrame>
    );
  }

  if (currentUser.role === "patient") {
    if (!currentUser.profile || currentUser.profile.type !== "patient") {
      return (
        <AppFrame {...frameProps}>
          <MissingProfile role="patient" />
        </AppFrame>
      );
    }

    const patientShell = (
      pageTitle: string,
      activePage: PatientNavigationPage,
      children: ReactNode,
    ) => (
      <PatientAppShell
        user={currentUser}
        image={signedInImage}
        activePage={activePage}
        pageTitle={pageTitle}
        onSignOut={frameProps.onSignOut}
        signingOut={signingOut}
        authError={authError}
      >
        {children}
      </PatientAppShell>
    );

    if (view === "assessment-form") {
      return patientShell(
        "Symptom Assessment",
        "assessment",
        <SymptomAssessmentForm
          key={currentUser.id}
          userId={currentUser.id}
          locale={currentUser.profile.locale}
          consent={currentUser.aiProcessingConsent}
          consentPending={consentPending}
          consentError={consentError}
          onConsentChange={(accepted) =>
            void saveAiProcessingConsent(accepted)
          }
        />,
      );
    }

    if (view === "assessment-result") {
      return patientShell(
        "Assessment Results",
        "assessment",
        <AssessmentStatusPage assessmentId={assessmentId} />,
      );
    }

    if (view === "patient-feature" && feature) {
      if (feature === "diagnosis-history") {
        return patientShell(
          "Diagnosis History",
          "diagnosis-history",
          <PatientAssessmentHistory />,
        );
      }

      return patientShell(
        getPatientFeatureTitle(feature),
        feature,
        <PatientFeaturePage feature={feature} />,
      );
    }

    if (view === "profile" || editing) {
      return patientShell(
        "Patient Profile",
        "profile",
        <PatientProfileEditor
          key={currentUser.id}
          profile={currentUser.profile}
          onCancel={() => {
            setEditing(false);
            if (view === "profile") {
              router.push("/");
            }
          }}
          onSave={savePatientProfile}
          consent={currentUser.aiProcessingConsent}
          consentPending={consentPending}
          consentError={consentError}
          onConsentChange={(accepted) => void saveAiProcessingConsent(accepted)}
        />,
      );
    }

    return patientShell(
      "Patient Dashboard",
      "dashboard",
      <PatientDashboard
        user={currentUser}
        profile={currentUser.profile}
        onEdit={() => {
          setSuccessMessage("");
          setEditing(true);
        }}
        successMessage={successMessage}
        activeAssessmentId={activeAssessmentId}
        consentPending={consentPending}
        consentError={consentError}
        onConsentChange={(accepted) =>
          void saveAiProcessingConsent(accepted)
        }
      />,
    );
  }

  if (currentUser.role === "credential_verifier") {
    return <VerificationWorkspace onSignOut={frameProps.onSignOut} signingOut={signingOut} />;
  }

  if (currentUser.role === "clinician") {
    if (!currentUser.profile || currentUser.profile.type !== "clinician") {
      return (
        <AppFrame {...frameProps}>
          <MissingProfile role="clinician" />
        </AppFrame>
      );
    }

    if (view === "profile" && currentUser.profile.verificationStatus === "approved") {
      return <ClinicianWorkspace user={currentUser} activeSection="settings" onSignOut={frameProps.onSignOut} signingOut={signingOut} />;
    }

    if (currentUser.profile.verificationStatus !== "approved" && (view === "clinician-section" || view === "dashboard")) {
      return <AppFrame {...frameProps}><section className="content-narrow"><p className="eyebrow">Clinician application</p><h1>Verification {currentUser.profile.verificationStatus}</h1><p className="lead">Clinician tools remain unavailable until a reviewer approves your registration. You can update professional details from your profile.</p><Link className="button button-primary" href="/clinician/profile">Review your profile</Link>{currentUser.profile.verificationStatus === "rejected" ? <p>Contact CuraLink support if you need to correct a rejected application.</p> : null}</section></AppFrame>;
    }

    if (view === "clinician-section") {
      return (
        <ClinicianWorkspace
          user={currentUser}
          activeSection={clinicianSection}
          onSignOut={frameProps.onSignOut}
          signingOut={signingOut}
        />
      );
    }

    if (view === "dashboard") {
      return (
        <ClinicianWorkspace
          user={currentUser}
          activeSection="dashboard"
          onSignOut={frameProps.onSignOut}
          signingOut={signingOut}
        />
      );
    }

    return (
      <AppFrame {...frameProps}>
        {editing ? (
          <ClinicianProfileEditor
            key={currentUser.id}
            profile={currentUser.profile}
            onCancel={() => setEditing(false)}
            onSave={saveClinicianProfile}
          />
        ) : (
          <ClinicianDashboard
            user={currentUser}
            profile={currentUser.profile}
            onEdit={() => {
              setSuccessMessage("");
              setEditing(true);
            }}
            successMessage={successMessage}
          />
        )}
      </AppFrame>
    );
  }

  return (
    <AppFrame {...frameProps}>
      <section className="content-narrow">
        <p className="eyebrow">CuraLink</p>
        <h1>This account type is not available in the profile experience yet.</h1>
      </section>
    </AppFrame>
  );
}
