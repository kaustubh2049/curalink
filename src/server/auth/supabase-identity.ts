import { createClient } from "@supabase/supabase-js";
import { AppError } from "@/server/errors";
import { getSupabaseEnvironment } from "@/server/portal/environment";
import connectDB from "@/server/db/mongodb";
import User from "@/server/models/User";

export interface SupabaseSessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  supabaseUserId: string;
}

function authClient() {
  const env = getSupabaseEnvironment();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function toTokens(session: {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  expires_in: number;
  user: { id: string };
} | null): SupabaseSessionTokens {
  if (!session?.access_token || !session.refresh_token || !session.user?.id) {
    throw new AppError("DEPENDENCY_UNAVAILABLE", "Supabase sign-in did not return a usable messaging session.", 503);
  }
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: (session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in) * 1000,
    supabaseUserId: session.user.id,
  };
}

export async function exchangeGoogleIdToken(idToken: string): Promise<SupabaseSessionTokens> {
  const { data, error } = await authClient().auth.signInWithIdToken({ provider: "google", token: idToken });
  if (error) throw new AppError("DEPENDENCY_UNAVAILABLE", "Could not establish the secure messaging identity. Try signing in again.", 503);
  return toTokens(data.session);
}

export async function refreshSupabaseTokens(refreshToken: string): Promise<SupabaseSessionTokens> {
  const { data, error } = await authClient().auth.refreshSession({ refresh_token: refreshToken });
  if (error) throw new AppError("UNAUTHENTICATED", "Your messaging session expired. Sign in again to continue.", 401);
  return toTokens(data.session);
}

export async function revokeSupabaseSession(accessToken: string, refreshToken: string): Promise<void> {
  const client = authClient();
  const { error: sessionError } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (sessionError) return;
  await client.auth.signOut({ scope: "local" });
}

export function assertIdentityMapping(existingId: string | undefined, receivedId: string): void {
  if (existingId && existingId !== receivedId) {
    throw new AppError("CONFLICT", "This Google account is already linked to a different CuraLink messaging identity.", 409);
  }
}

export async function linkSupabaseIdentity(googleSubject: string, supabaseUserId: string): Promise<void> {
  await connectDB();
  const user = await User.findOne({ googleSubject });
  if (!user) throw new AppError("UNAUTHENTICATED", "The CuraLink account could not be linked to messaging.", 401);
  assertIdentityMapping(user.supabaseAuthUserId, supabaseUserId);
  if (user.supabaseAuthUserId) return;

  try {
    await User.updateOne(
      { _id: user._id, $or: [{ supabaseAuthUserId: { $exists: false } }, { supabaseAuthUserId: null }, { supabaseAuthUserId: supabaseUserId }] },
      { $set: { supabaseAuthUserId: supabaseUserId } },
    );
  } catch (error) {
    if (!(typeof error === "object" && error !== null && "code" in error && error.code === 11000)) throw error;
  }
  const linked = await User.findById(user._id).select("supabaseAuthUserId").lean();
  assertIdentityMapping(linked?.supabaseAuthUserId, supabaseUserId);
  if (!linked?.supabaseAuthUserId) throw new AppError("CONFLICT", "Could not securely link the CuraLink messaging identity.", 409);
}
