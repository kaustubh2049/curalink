import type { PrivacyNotice } from "@/lib/privacy-notice";

export type UserRole =
  | "unassigned"
  | "patient"
  | "clinician"
  | "credential_verifier";
export type CompletionStatus = "incomplete" | "complete";
export type VerificationStatus = "pending" | "approved" | "rejected" | "suspended";

export interface PatientMedicalContext {
  conditions: string[];
  medications: string[];
  allergies: string[];
  surgeries: string[];
  familyHistory: string[];
}

export interface WeeklyAvailability {
  weekday: number;
  startTime: string;
  endTime: string;
  timezone: string;
  slotDurationMinutes: number;
  effectiveFrom?: string;
  effectiveUntil?: string;
}

export interface PatientProfile {
  type: "patient";
  locale?: string;
  region?: string;
  medicalContext: PatientMedicalContext;
  completionStatus: CompletionStatus;
}

export interface ClinicianProfile {
  type: "clinician";
  displayName: string;
  specialty: string;
  licenseType: string;
  licenseNumber: string;
  licenseJurisdiction: string;
  verificationStatus: VerificationStatus;
  completionStatus: CompletionStatus;
  experienceYears?: number;
  bio?: string;
  feeMinor?: number;
  currency: string;
  weeklyAvailability: WeeklyAvailability[];
  directoryVisibility: boolean;
}

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  image?: string;
  role: UserRole;
  onboardingStatus: CompletionStatus;
  status: "active" | "suspended" | "deletion_pending" | "deleted";
  profile: PatientProfile | ClinicianProfile | null;
}

export interface PatientProfileUpdate {
  locale?: string;
  region?: string;
  medicalContext?: Partial<PatientMedicalContext>;
}

export interface ClinicianProfileUpdate {
  displayName?: string;
  specialty?: string;
  experienceYears?: number;
  bio?: string;
  feeMinor?: number;
  currency?: string;
  weeklyAvailability?: WeeklyAvailability[];
}

interface ApiErrorBody {
  success?: unknown;
  message?: unknown;
  code?: unknown;
  fieldErrors?: unknown;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isCompletionStatus(value: unknown): value is CompletionStatus {
  return value === "incomplete" || value === "complete";
}

function isPatientProfile(value: unknown): value is PatientProfile {
  if (!isRecord(value) || value.type !== "patient") {
    return false;
  }

  const medicalContext = value.medicalContext;
  return (
    isCompletionStatus(value.completionStatus) &&
    isRecord(medicalContext) &&
    isStringArray(medicalContext.conditions) &&
    isStringArray(medicalContext.medications) &&
    isStringArray(medicalContext.allergies) &&
    isStringArray(medicalContext.surgeries) &&
    isStringArray(medicalContext.familyHistory) &&
    (value.locale === undefined || typeof value.locale === "string") &&
    (value.region === undefined || typeof value.region === "string")
  );
}

function isWeeklyAvailability(value: unknown): value is WeeklyAvailability {
  return (
    isRecord(value) &&
    typeof value.weekday === "number" &&
    typeof value.startTime === "string" &&
    typeof value.endTime === "string" &&
    typeof value.timezone === "string" &&
    typeof value.slotDurationMinutes === "number" &&
    (value.effectiveFrom === undefined ||
      typeof value.effectiveFrom === "string") &&
    (value.effectiveUntil === undefined ||
      typeof value.effectiveUntil === "string")
  );
}

function isClinicianProfile(value: unknown): value is ClinicianProfile {
  if (!isRecord(value) || value.type !== "clinician") {
    return false;
  }

  return (
    typeof value.displayName === "string" &&
    typeof value.specialty === "string" &&
    typeof value.licenseType === "string" &&
    typeof value.licenseNumber === "string" &&
    typeof value.licenseJurisdiction === "string" &&
    (value.verificationStatus === "pending" ||
      value.verificationStatus === "approved" ||
      value.verificationStatus === "rejected" ||
      value.verificationStatus === "suspended") &&
    isCompletionStatus(value.completionStatus) &&
    (value.experienceYears === undefined ||
      typeof value.experienceYears === "number") &&
    (value.bio === undefined || typeof value.bio === "string") &&
    (value.feeMinor === undefined || typeof value.feeMinor === "number") &&
    typeof value.currency === "string" &&
    Array.isArray(value.weeklyAvailability) &&
    value.weeklyAvailability.every(isWeeklyAvailability) &&
    typeof value.directoryVisibility === "boolean"
  );
}

function isCurrentUser(value: unknown): value is CurrentUser {
  if (!isRecord(value)) {
    return false;
  }

  const role =
    value.role === "unassigned" ||
    value.role === "patient" ||
    value.role === "clinician" ||
    value.role === "credential_verifier";
  const profileMatchesRole =
    value.profile === null ||
    (value.role === "patient" && isPatientProfile(value.profile)) ||
    (value.role === "clinician" && isClinicianProfile(value.profile));

  return (
    typeof value.id === "string" &&
    typeof value.email === "string" &&
    typeof value.name === "string" &&
    (value.image === undefined || typeof value.image === "string") &&
    role &&
    isCompletionStatus(value.onboardingStatus) &&
    (value.status === "active" ||
      value.status === "suspended" ||
      value.status === "deletion_pending" ||
      value.status === "deleted") &&
    profileMatchesRole
  );
}

function isPrivacyNotice(value: unknown): value is PrivacyNotice {
  return (
    isRecord(value) &&
    typeof value.version === "string" &&
    value.version.length > 0 &&
    typeof value.text === "string" &&
    value.text.length > 0
  );
}

function readFieldErrors(value: unknown): Record<string, string[]> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const fieldErrors: Record<string, string[]> = {};
  for (const [field, messages] of Object.entries(value)) {
    if (!Array.isArray(messages)) {
      return undefined;
    }

    const textMessages: string[] = [];
    for (const message of messages) {
      if (typeof message !== "string") {
        return undefined;
      }
      textMessages.push(message);
    }
    fieldErrors[field] = textMessages;
  }

  return fieldErrors;
}

async function requestData(
  path: string,
  init: RequestInit = {},
): Promise<unknown> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
  });

  let payload: ApiErrorBody;
  try {
    const body: unknown = await response.json();
    if (!isRecord(body)) {
      throw new Error("The server returned an invalid response.");
    }
    payload = body;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(
      "The server returned an invalid response.",
      response.status,
    );
  }

  if (!response.ok || payload.success !== true) {
    throw new ApiError(
      typeof payload.message === "string"
        ? payload.message
        : "The request could not be completed.",
      response.status,
      typeof payload.code === "string" ? payload.code : undefined,
      readFieldErrors(payload.fieldErrors),
    );
  }

  if (!("data" in payload)) {
    throw new ApiError("The server response did not include data.", response.status);
  }

  return payload.data;
}

export async function getCurrentUser(): Promise<CurrentUser> {
  const data = await requestData("/api/v1/me", { cache: "no-store" });
  if (!isCurrentUser(data)) {
    throw new ApiError("The server returned invalid account information.", 502);
  }
  return data;
}

export async function getPrivacyNotice(): Promise<PrivacyNotice> {
  const data = await requestData("/api/v1/privacy-notice", {
    cache: "no-store",
  });
  if (!isPrivacyNotice(data)) {
    throw new ApiError("The configured privacy notice is invalid.", 502);
  }
  return data;
}

export async function registerPatient(privacyNoticeVersion: string): Promise<void> {
  await requestData("/api/v1/registration/patient", {
    method: "POST",
    body: JSON.stringify({ privacyNoticeVersion }),
  });
}

export interface ClinicianRegistration {
  displayName: string;
  specialty: string;
  licenseType: string;
  licenseNumber: string;
  licenseJurisdiction: string;
  privacyNoticeVersion: string;
}

export async function registerClinician(
  registration: ClinicianRegistration,
): Promise<void> {
  await requestData("/api/v1/registration/clinician", {
    method: "POST",
    body: JSON.stringify(registration),
  });
}

export async function updatePatientProfile(
  update: PatientProfileUpdate,
): Promise<void> {
  await requestData("/api/v1/me/patient-profile", {
    method: "PATCH",
    body: JSON.stringify(update),
  });
}

export async function updateClinicianProfile(
  update: ClinicianProfileUpdate,
): Promise<void> {
  await requestData("/api/v1/me/clinician-profile", {
    method: "PATCH",
    body: JSON.stringify(update),
  });
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.fieldErrors) {
      const details = Object.entries(error.fieldErrors)
        .map(([field, messages]) => `${field}: ${messages.join(" ")}`)
        .join(" ");
      return details ? `${error.message} ${details}` : error.message;
    }
    return error.message;
  }

  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}
