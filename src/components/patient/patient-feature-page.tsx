import Link from "next/link";
import { MedicineAnalyzer } from "@/components/patient/medicine-analyzer";
import { ClinicianDirectory, PatientAppointments, PatientMedicalRecords, PatientMessages, PatientNotifications, PatientSupport, PatientSettings } from "@/components/patient/portal-workflows";

export type PatientFeature =
  | "diagnosis-history"
  | "medicine-analyzer"
  | "find-doctors"
  | "appointments"
  | "medical-records"
  | "messages"
  | "notifications"
  | "support"
  | "settings";

const featureDetails: Record<
  PatientFeature,
  { title: string; description: string; missing: string }
> = {
  "diagnosis-history": {
    title: "Diagnosis History",
    description:
      "Review past symptom assessments and their completed reports.",
    missing: "Your saved assessments will appear in the history list.",
  },
  "medicine-analyzer": {
    title: "Medicine Analyzer",
    description:
      "Upload a clear medicine image for an AI-generated information report.",
    missing: "Choose a JPG, JPEG, PNG, or WEBP image to begin.",
  },
  "find-doctors": {
    title: "Find Doctors",
    description:
      "Browse verified clinicians and their professional profiles.",
    missing: "There is no clinician-directory API available yet.",
  },
  appointments: {
    title: "Appointments",
    description:
      "Review and manage consultations from your CuraLink account.",
    missing: "There are no appointment-listing or booking APIs available yet.",
  },
  "medical-records": {
    title: "Medical Records",
    description:
      "Manage health documents and records linked to your patient profile.",
    missing: "There is no medical-records API available yet.",
  },
  messages: {
    title: "Messages",
    description:
      "Messages with clinicians are not connected in this version of CuraLink.",
    missing: "There is no messaging API available yet.",
  },
  notifications: {
    title: "Notifications",
    description: "Updates about appointments, messages, and assessment sharing.",
    missing: "Notifications are loading from your account.",
  },
  support: {
    title: "Support",
    description:
      "CuraLink support requests are not connected in this version.",
    missing: "There is no support-request API available yet.",
  },
  settings: {
    title: "Settings",
    description:
      "Account settings are managed through your existing profile and Google sign-in.",
    missing: "There are no additional patient-settings APIs available yet.",
  },
};

export function getPatientFeatureTitle(feature: PatientFeature): string {
  return featureDetails[feature].title;
}

export function PatientFeaturePage({ feature }: { feature: PatientFeature }) {
  if (feature === "medicine-analyzer") {
    return <MedicineAnalyzer />;
  }
  if (feature === "find-doctors") return <ClinicianDirectory />;
  if (feature === "appointments") return <PatientAppointments />;
  if (feature === "medical-records") return <PatientMedicalRecords />;
  if (feature === "messages") return <PatientMessages />;
  if (feature === "notifications") return <PatientNotifications />;
  if (feature === "support") return <PatientSupport />;
  if (feature === "settings") return <PatientSettings />;

  const details = featureDetails[feature];

  return (
    <div className="stitch-page-stack">
      <section className="stitch-page-intro">
        <div>
          <p className="stitch-kicker">CuraLink patient workspace</p>
          <h2>{details.title}</h2>
          <p className="stitch-body">{details.description}</p>
        </div>
      </section>
      <section className="stitch-card feature-empty-card">
        <span className="feature-empty-icon" aria-hidden="true">
          ◌
        </span>
        <h3>This section is not connected yet</h3>
        <p className="stitch-body">{details.missing}</p>
        <p className="stitch-caption">
          Sample appointments, doctors, messages, and records are intentionally
          not shown.
        </p>
        {feature === "diagnosis-history" ? (
          <Link
            className="stitch-button stitch-button-primary"
            href="/assessments/new"
          >
            Start a symptom assessment
          </Link>
        ) : null}
      </section>
    </div>
  );
}
