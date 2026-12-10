export const VAPI_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY ?? "";
export const VAPI_ASSISTANT_ID = process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID ?? "";

export const VAPI_PATIENT_TOOLS_PATH = "/api/v1/vapi/tools";

export const PATIENT_VOICE_ROUTES = {
  dashboard: "/",
  assessment: "/assessments/new",
  assessmentHistory: "/patient/diagnosis-history",
  medicineAnalyzer: "/patient/medicine-analyzer",
  doctors: "/patient/find-doctors",
  appointments: "/patient/appointments",
  records: "/patient/medical-records",
  messages: "/patient/messages",
  support: "/patient/support",
  profile: "/patient/profile",
} as const;

export type PatientVoiceRoute = keyof typeof PATIENT_VOICE_ROUTES;
