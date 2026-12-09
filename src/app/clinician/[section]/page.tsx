import { notFound } from "next/navigation";

import CuraLinkApp from "@/components/curalink-app";

const clinicianSections = [
  "dashboard",
  "patients",
  "patient-profile",
  "assessment-reviews",
  "messages",
  "medical-records",
  "notifications",
  "appointments",
  "research-assistant",
  "profile",
  "settings",
] as const;

export default async function ClinicianSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const activeSection = clinicianSections.find(
    (candidate) => candidate === section,
  );
  if (!activeSection) {
    notFound();
  }

  if (activeSection === "profile") {
    return <CuraLinkApp view="profile" />;
  }

  return (
    <CuraLinkApp
      view="clinician-section"
      clinicianSection={activeSection}
    />
  );
}
