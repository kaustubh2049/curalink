import CuraLinkApp from "@/components/curalink-app";

export default async function AssessmentPage({
  params,
}: {
  params: Promise<{ assessmentId: string }>;
}) {
  const { assessmentId } = await params;
  return (
    <CuraLinkApp view="assessment-result" assessmentId={assessmentId} />
  );
}
