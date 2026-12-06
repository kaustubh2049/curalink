import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnvironment } from "./environment";
import { AppError } from "@/server/errors";

let adminClient: SupabaseClient | undefined;
export function getSupabaseAdmin(): SupabaseClient {
  if (adminClient) return adminClient;
  const env = getSupabaseEnvironment();
  adminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return adminClient;
}

export function messagingStorageError(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error
    ? String((error as { code?: unknown }).code ?? "")
    : "";
  if (["42P01", "PGRST204", "PGRST205"].includes(code)) {
    return new AppError("DEPENDENCY_UNAVAILABLE", "The messaging database has not been initialized. A CuraLink administrator must run the Supabase messaging migration.", 503);
  }
  return new AppError("DEPENDENCY_UNAVAILABLE", "Messaging is temporarily unavailable.", 503);
}

export function getSupabaseUser(accessToken: string): SupabaseClient {
  const env = getSupabaseEnvironment();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    accessToken: async () => accessToken,
  });
}

export function isConversationParticipant(
  conversation: { patient_auth_id: string | null; clinician_auth_id: string | null },
  supabaseUserId: string,
): boolean {
  return conversation.patient_auth_id === supabaseUserId || conversation.clinician_auth_id === supabaseUserId;
}
