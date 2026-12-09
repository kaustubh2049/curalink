import { AI_PROCESSING_CONSENT_VERSION } from "@/lib/ai-consent";
import { requestJson } from "@/lib/client-request-cache";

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
  qualification?: string;
  specialty: string;
  clinicName?: string;
  clinicAddress?: string;
  contactPhone?: string;
  consultationTypes?: ("online" | "offline")[];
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
  aiProcessingConsent: AiProcessingConsentState;
}

export interface AiProcessingConsentState {
  accepted: boolean;
  version: string | null;
}

export type AssessmentStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export interface AssessmentSymptoms {
  primary: string;
  additional: string[];
  duration: string;
  severity: number;
  onset: "sudden" | "gradual" | "unknown";
  bodyLocation?: string;
  notes?: string;
}

export interface AssessmentSubmission {
  symptoms: AssessmentSymptoms;
  inputLanguage: string;
  preferredLanguage: string;
}

export interface AssessmentReport {
  summary: string;
  possibleExplanations: { name: string; reason: string }[];
  urgency: "emergency" | "urgent" | "routine";
  urgencyReason: string;
  warningSigns: string[];
  recommendations: string[];
  disclaimer: string;
  researchStatus?: "available" | "empty" | "unavailable" | "skipped";
  researchSources?: {
    title: string;
    authors: string[];
    journal: string;
    publicationDate: string;
    pmid: string;
    doi: string | null;
    url: string;
    abstract: string;
    relevanceSummary: string;
  }[];
}

export interface AssessmentAgentRun {
  stage: "bhasha" | "lakshan" | "suraksha" | "shodh" | "nidan";
  provider: "groq" | "gemini" | "pubmed" | "none";
  model: string;
  status: "completed" | "skipped" | "unavailable";
}

export interface AssessmentRecord {
  _id: string;
  symptoms: AssessmentSymptoms;
  inputLanguage: string;
  preferredLanguage: string;
  status: AssessmentStatus;
  agentRuns?: AssessmentAgentRun[];
  result?: AssessmentReport | null;
  clinicianReviews?: ClinicianAssessmentReview[];
  createdAt: string;
  processingStartedAt?: string;
  completedAt?: string;
  lastError?: string | null;
}

export interface ClinicianAssessmentReview {
  clinicianName: string;
  notes: string;
  status: "in_progress" | "completed";
  updatedAt: string;
}

export interface AssessmentHistoryItem {
  assessmentId: string;
  primarySymptom: string;
  severity: number;
  status: AssessmentStatus;
  urgency: AssessmentReport["urgency"] | null;
  createdAt: string;
  completedAt: string | null;
  hasClinicianReview?: boolean;
}

export interface AssessmentSubmissionResult {
  assessmentId: string;
  status: AssessmentStatus;
  createdAt: string;
}

export interface PatientProfileUpdate {
  locale?: string;
  region?: string;
  medicalContext?: Partial<PatientMedicalContext>;
}

export interface ClinicianProfileUpdate {
  displayName?: string;
  qualification?: string;
  specialty?: string;
  clinicName?: string;
  clinicAddress?: string;
  contactPhone?: string;
  consultationTypes?: ("online" | "offline")[];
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

export const SESSION_EXPIRED_EVENT = "curalink:session-expired";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isCompletionStatus(value: unknown): value is CompletionStatus {
  return value === "incomplete" || value === "complete";
}

function isAiProcessingConsentState(
  value: unknown,
): value is AiProcessingConsentState {
  return (
    isRecord(value) &&
    typeof value.accepted === "boolean" &&
    (value.version === null || typeof value.version === "string")
  );
}

function isAssessmentStatus(value: unknown): value is AssessmentStatus {
  return (
    value === "pending" ||
    value === "processing" ||
    value === "completed" ||
    value === "failed"
  );
}

function isAssessmentSymptoms(value: unknown): value is AssessmentSymptoms {
  return (
    isRecord(value) &&
    typeof value.primary === "string" &&
    isStringArray(value.additional) &&
    typeof value.duration === "string" &&
    typeof value.severity === "number" &&
    (value.onset === "sudden" ||
      value.onset === "gradual" ||
      value.onset === "unknown") &&
    (value.bodyLocation === undefined ||
      typeof value.bodyLocation === "string") &&
    (value.notes === undefined || typeof value.notes === "string")
  );
}

function isAssessmentReport(value: unknown): value is AssessmentReport {
  return (
    isRecord(value) &&
    typeof value.summary === "string" &&
    Array.isArray(value.possibleExplanations) &&
    value.possibleExplanations.every(
      (explanation) =>
        isRecord(explanation) &&
        typeof explanation.name === "string" &&
        typeof explanation.reason === "string",
    ) &&
    (value.urgency === "emergency" ||
      value.urgency === "urgent" ||
      value.urgency === "routine") &&
    typeof value.urgencyReason === "string" &&
    isStringArray(value.warningSigns) &&
    isStringArray(value.recommendations) &&
    typeof value.disclaimer === "string" &&
    (value.researchStatus === undefined ||
      value.researchStatus === "available" ||
      value.researchStatus === "empty" ||
      value.researchStatus === "unavailable" ||
      value.researchStatus === "skipped") &&
    (value.researchSources === undefined ||
      (Array.isArray(value.researchSources) &&
        value.researchSources.every(
          (source) =>
            isRecord(source) &&
            typeof source.title === "string" &&
            isStringArray(source.authors) &&
            typeof source.journal === "string" &&
            typeof source.publicationDate === "string" &&
            typeof source.pmid === "string" &&
            (source.doi === null || typeof source.doi === "string") &&
            typeof source.url === "string" &&
            typeof source.abstract === "string" &&
            typeof source.relevanceSummary === "string",
        )))
  );
}

function isAssessmentRecord(value: unknown): value is AssessmentRecord {
  return (
    isRecord(value) &&
    typeof value._id === "string" &&
    isAssessmentSymptoms(value.symptoms) &&
    typeof value.inputLanguage === "string" &&
    typeof value.preferredLanguage === "string" &&
    isAssessmentStatus(value.status) &&
    (value.agentRuns === undefined ||
      (Array.isArray(value.agentRuns) && value.agentRuns.every((run) =>
        isRecord(run) &&
        (run.stage === "bhasha" || run.stage === "lakshan" || run.stage === "suraksha" || run.stage === "shodh" || run.stage === "nidan") &&
        (run.provider === "groq" || run.provider === "gemini" || run.provider === "pubmed" || run.provider === "none") &&
        typeof run.model === "string" &&
        (run.status === "completed" || run.status === "skipped" || run.status === "unavailable")
      ))) &&
    (value.result === undefined ||
      value.result === null ||
      isAssessmentReport(value.result)) &&
    (value.clinicianReviews === undefined ||
      (Array.isArray(value.clinicianReviews) && value.clinicianReviews.every((review) =>
        isRecord(review) &&
        typeof review.clinicianName === "string" &&
        typeof review.notes === "string" &&
        (review.status === "in_progress" || review.status === "completed") &&
        typeof review.updatedAt === "string"
      ))) &&
    typeof value.createdAt === "string" &&
    (value.processingStartedAt === undefined || typeof value.processingStartedAt === "string") &&
    (value.completedAt === undefined ||
      typeof value.completedAt === "string") &&
    (value.lastError === undefined ||
      value.lastError === null ||
      typeof value.lastError === "string")
  );
}

function isAssessmentHistoryItem(
  value: unknown,
): value is AssessmentHistoryItem {
  return (
    isRecord(value) &&
    typeof value.assessmentId === "string" &&
    typeof value.primarySymptom === "string" &&
    typeof value.severity === "number" &&
    isAssessmentStatus(value.status) &&
    (value.urgency === null ||
      value.urgency === "emergency" ||
      value.urgency === "urgent" ||
      value.urgency === "routine") &&
    typeof value.createdAt === "string" &&
    (value.completedAt === null || typeof value.completedAt === "string") &&
    (value.hasClinicianReview === undefined || typeof value.hasClinicianReview === "boolean")
  );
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
    (value.qualification === undefined || typeof value.qualification === "string") &&
    typeof value.specialty === "string" &&
    (value.clinicName === undefined || typeof value.clinicName === "string") &&
    (value.clinicAddress === undefined || typeof value.clinicAddress === "string") &&
    (value.contactPhone === undefined || typeof value.contactPhone === "string") &&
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
    profileMatchesRole &&
    isAiProcessingConsentState(value.aiProcessingConsent)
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

  const response = await requestJson<unknown>(path, {
    ...init,
    headers,
    credentials: "same-origin",
  });
  if (response.status === 401 && typeof window !== "undefined") {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }

  let payload: ApiErrorBody;
  try {
    const body: unknown = response.body;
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

export { AI_PROCESSING_CONSENT_VERSION } from "@/lib/ai-consent";

export async function updateAiProcessingConsent(
  accepted: boolean,
): Promise<AiProcessingConsentState> {
  const data = await requestData("/api/v1/me/ai-consent", {
    method: "PUT",
    body: JSON.stringify(
      accepted
        ? { accepted: true, version: AI_PROCESSING_CONSENT_VERSION }
        : { accepted: false },
    ),
  });
  if (!isAiProcessingConsentState(data)) {
    throw new ApiError("The server returned invalid AI consent information.", 502);
  }
  return data;
}

export async function createAssessment(
  submission: AssessmentSubmission,
): Promise<AssessmentSubmissionResult> {
  const data = await requestData("/api/v1/assessments", {
    method: "POST",
    body: JSON.stringify(submission),
  });
  if (
    !isRecord(data) ||
    typeof data.assessmentId !== "string" ||
    !isAssessmentStatus(data.status) ||
    typeof data.createdAt !== "string"
  ) {
    throw new ApiError("The server returned invalid assessment information.", 502);
  }
  return {
    assessmentId: data.assessmentId,
    status: data.status,
    createdAt: data.createdAt,
  };
}

export async function getAssessment(
  assessmentId: string,
  signal?: AbortSignal,
): Promise<AssessmentRecord> {
  const data = await requestData(
    `/api/v1/assessments/${encodeURIComponent(assessmentId)}`,
    { cache: "no-store", signal },
  );
  if (!isAssessmentRecord(data)) {
    throw new ApiError("The server returned invalid assessment information.", 502);
  }
  return data;
}

export async function getAssessmentHistory(
  signal?: AbortSignal,
): Promise<AssessmentHistoryItem[]> {
  const data = await requestData("/api/v1/assessments", {
    cache: "no-store",
    signal,
  });
  if (!Array.isArray(data)) {
    throw new ApiError(
      "The server returned invalid assessment history.",
      502,
    );
  }

  const history: AssessmentHistoryItem[] = [];
  for (const item of data) {
    if (!isAssessmentHistoryItem(item)) {
      throw new ApiError(
        "The server returned invalid assessment history.",
        502,
      );
    }
    history.push(item);
  }
  return history;
}

export async function registerPatient(): Promise<void> {
  await requestData("/api/v1/registration/patient", {
    method: "POST",
  });
}

export interface ClinicianRegistration {
  displayName: string;
  qualification: string;
  specialty: string;
  licenseType: string;
  licenseNumber: string;
  licenseJurisdiction: string;
  experienceYears?: number;
  clinicName?: string;
  clinicAddress?: string;
  contactPhone?: string;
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
