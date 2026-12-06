import { NextResponse } from "next/server";
import { requireApprovedClinician, requireRole } from "@/server/auth/guards";
import { getMessagingIdentity } from "@/server/auth/session";
import { getSupabaseEnvironment } from "@/server/portal/environment";
import { errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireRole(["patient", "clinician"]);
    if (user.role === "clinician") await requireApprovedClinician(user);
    const identity = getMessagingIdentity(user);
    const env = getSupabaseEnvironment();
    return NextResponse.json({ success: true, correlationId, data: { token: identity.accessToken, supabaseUserId: identity.userId, url: env.NEXT_PUBLIC_SUPABASE_URL, publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, expiresAt: identity.expiresAt } }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return errorResponse(error, correlationId); }
}
