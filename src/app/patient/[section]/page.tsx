import { notFound } from "next/navigation";

import CuraLinkApp from "@/components/curalink-app";
import type { PatientFeature } from "@/components/patient/patient-feature-page";

const patientFeatures: PatientFeature[] = [
  "diagnosis-history",
  "medicine-analyzer",
  "find-doctors",
  "appointments",
  "medical-records",
  "messages",
  "notifications",
  "support",
  "settings",
];

export default async function PatientSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (section === "profile" || section === "settings") {
    return <CuraLinkApp view="profile" />;
  }

  const feature = patientFeatures.find((candidate) => candidate === section);
  if (!feature) {
    notFound();
  }

  return (
    <CuraLinkApp view="patient-feature" feature={feature} />
  );
}
