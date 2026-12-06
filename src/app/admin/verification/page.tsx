import { redirect } from "next/navigation";
import { requireRole } from "@/server/auth/guards";
import CuraLinkApp from "@/components/curalink-app";

export default async function AdminVerificationPage() {
  try { await requireRole(["credential_verifier"]); } catch { redirect("/"); }
  return <CuraLinkApp view="reviewer" />;
}
