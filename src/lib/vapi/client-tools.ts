import type Vapi from "@vapi-ai/web";

type VapiOverrides = NonNullable<Parameters<Vapi["start"]>[1]>;
type VapiTool = NonNullable<VapiOverrides["tools:append"]>[number];

export const PATIENT_NAVIGATION_TOOL: VapiTool = {
  type: "function",
  function: {
    name: "navigate_patient",
    description: "Navigate the signed-in patient to a CuraLink page. Use only the provided destination enum; never construct a URL.",
    parameters: {
      type: "object",
      properties: {
        destination: {
          type: "string",
          enum: ["dashboard", "assessment", "assessmentHistory", "medicineAnalyzer", "doctors", "appointments", "records", "messages", "support", "profile"],
          description: "The CuraLink patient page to open.",
        },
      },
      required: ["destination"],
    },
  },
};

export const PATIENT_ACTION_TOOLS: VapiTool[] = [
  {
    type: "function",
    function: {
      name: "start_assessment",
      description: "Prepare the patient's symptom assessment details for review in CuraLink. This does not submit the assessment.",
      parameters: {
        type: "object",
        properties: {
          symptoms: { type: "object", properties: {
            primary: { type: "string" }, additional: { type: "array", items: { type: "string" } }, duration: { type: "string" }, severity: { type: "integer" }, onset: { type: "string", enum: ["sudden", "gradual", "unknown"] }, bodyLocation: { type: "string" }, notes: { type: "string" },
          }, required: ["primary", "additional", "duration", "severity", "onset"] },
          inputLanguage: { type: "string", enum: ["Bengali", "English", "Gujarati", "Hindi", "Kannada", "Malayalam", "Marathi", "Punjabi", "Tamil", "Telugu", "Urdu"] },
          preferredLanguage: { type: "string", enum: ["Bengali", "English", "Gujarati", "Hindi", "Kannada", "Malayalam", "Marathi", "Punjabi", "Tamil", "Telugu", "Urdu"] },
        }, required: ["symptoms", "inputLanguage", "preferredLanguage"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "prepare_appointment_booking",
      description: "Validate an appointment request and show a confirmation preview. Never claim it is booked; the patient must confirm in CuraLink.",
      parameters: {
        type: "object",
        properties: { clinicianId: { type: "string" }, type: { type: "string", enum: ["online", "offline"] }, startAt: { type: "string", description: "ISO datetime from get_doctor_availability" }, endAt: { type: "string", description: "ISO datetime from get_doctor_availability" }, timezone: { type: "string" }, reason: { type: "string" } },
        required: ["clinicianId", "type", "startAt", "endAt", "timezone", "reason"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "prepare_appointment_action",
      description: "Prepare a cancellation or proposed-time acceptance for patient review. Never modify an appointment; wait for confirmation in CuraLink.",
      parameters: { type: "object", properties: { appointmentId: { type: "string" }, action: { type: "string", enum: ["cancel", "accept_reschedule"] } }, required: ["appointmentId", "action"] },
    },
  },
];
