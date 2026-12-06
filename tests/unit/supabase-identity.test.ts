import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const createClient = vi.hoisted(() => vi.fn());
const persistence = vi.hoisted(() => ({
  findOne: vi.fn(),
  updateOne: vi.fn(),
  findById: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("@/server/db/mongodb", () => ({ default: vi.fn() }));
vi.mock("@/server/models/User", () => ({ default: persistence }));

const savedEnv = new Map<string, string | undefined>();
const envKeys = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"];

afterEach(() => {
  vi.clearAllMocks();
  for (const [key, value] of savedEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  savedEnv.clear();
});

function configure() {
  for (const key of envKeys) savedEnv.set(key, process.env[key]);
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: "https://curalink-test.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic",
    SUPABASE_SECRET_KEY: "sb_secret_synthetic",
  });
}

describe("NextAuth to Supabase Auth identity bridge", () => {
  it("exchanges a Google ID token with Supabase Auth and returns only the session identity", async () => {
    configure();
    const signInWithIdToken = vi.fn().mockResolvedValue({ data: { session: {
      access_token: "short-user-access-token", refresh_token: "server-refresh-token",
      expires_at: 1_900_000_000, expires_in: 3600, user: { id: "a2aa95b7-79f8-4f54-8a8b-bd29f0849acf" },
    } }, error: null });
    createClient.mockReturnValue({ auth: { signInWithIdToken } });

    const { exchangeGoogleIdToken } = await import("@/server/auth/supabase-identity");
    const result = await exchangeGoogleIdToken("synthetic-google-id-token");

    expect(createClient).toHaveBeenCalledWith(
      "https://curalink-test.supabase.co",
      "sb_publishable_synthetic",
      expect.objectContaining({ auth: expect.objectContaining({ persistSession: false }) }),
    );
    expect(signInWithIdToken).toHaveBeenCalledWith({ provider: "google", token: "synthetic-google-id-token" });
    expect(result).toEqual({
      accessToken: "short-user-access-token", refreshToken: "server-refresh-token",
      expiresAt: 1_900_000_000_000, supabaseUserId: "a2aa95b7-79f8-4f54-8a8b-bd29f0849acf",
    });
    expect(result).not.toHaveProperty("secretKey");
  }, 15_000);

  it("refreshes the Supabase session using its refresh token and replaces both rotated tokens", async () => {
    configure();
    const refreshSession = vi.fn().mockResolvedValue({ data: { session: {
      access_token: "refreshed-access", refresh_token: "rotated-refresh",
      expires_at: 1_900_000_100, expires_in: 3600, user: { id: "e6e272f8-9f31-4528-ae76-af9d4efff520" },
    } }, error: null });
    createClient.mockReturnValue({ auth: { refreshSession } });
    const { refreshSupabaseTokens } = await import("@/server/auth/supabase-identity");
    const result = await refreshSupabaseTokens("old-refresh-token");
    expect(refreshSession).toHaveBeenCalledWith({ refresh_token: "old-refresh-token" });
    expect(result).toMatchObject({ accessToken: "refreshed-access", refreshToken: "rotated-refresh", supabaseUserId: "e6e272f8-9f31-4528-ae76-af9d4efff520" });
  });

  it("revokes only the current Supabase session on logout", async () => {
    configure();
    const setSession = vi.fn().mockResolvedValue({ error: null });
    const signOut = vi.fn().mockResolvedValue({ error: null });
    createClient.mockReturnValue({ auth: { setSession, signOut } });
    const { revokeSupabaseSession } = await import("@/server/auth/supabase-identity");
    await revokeSupabaseSession("active-access", "active-refresh");
    expect(setSession).toHaveBeenCalledWith({ access_token: "active-access", refresh_token: "active-refresh" });
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("rejects remapping a Google identity to a different Supabase Auth user", async () => {
    const { assertIdentityMapping } = await import("@/server/auth/supabase-identity");
    expect(() => assertIdentityMapping("existing-auth-id", "existing-auth-id")).not.toThrow();
    expect(() => assertIdentityMapping("existing-auth-id", "different-auth-id")).toThrow(/already linked/);
  });

  it("persists the Supabase Auth UUID on the matching Mongo Google identity", async () => {
    persistence.findOne.mockResolvedValue({ _id: "mongo-user-id", supabaseAuthUserId: undefined });
    persistence.updateOne.mockResolvedValue({ modifiedCount: 1 });
    persistence.findById.mockReturnValue({ select: () => ({ lean: async () => ({ supabaseAuthUserId: "a2aa95b7-79f8-4f54-8a8b-bd29f0849acf" }) }) });
    const { linkSupabaseIdentity } = await import("@/server/auth/supabase-identity");
    await linkSupabaseIdentity("google-subject", "a2aa95b7-79f8-4f54-8a8b-bd29f0849acf");
    expect(persistence.findOne).toHaveBeenCalledWith({ googleSubject: "google-subject" });
    expect(persistence.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: "mongo-user-id" }),
      { $set: { supabaseAuthUserId: "a2aa95b7-79f8-4f54-8a8b-bd29f0849acf" } },
    );
  });
});

describe("participant RLS and API authorization", () => {
  it("denies nonparticipants and allows only either conversation identity", async () => {
    const { isConversationParticipant } = await import("@/server/portal/supabase");
    const conversation = { patient_auth_id: "patient-auth-id", clinician_auth_id: "clinician-auth-id" };
    expect(isConversationParticipant(conversation, "patient-auth-id")).toBe(true);
    expect(isConversationParticipant(conversation, "clinician-auth-id")).toBe(true);
    expect(isConversationParticipant(conversation, "other-auth-id")).toBe(false);
  });

  it("defines authenticated-only table and private channel policies on JWT sub", () => {
    const migration = readFileSync("supabase/migrations/202612070001_messaging_supabase_auth.sql", "utf8");
    expect(migration).toContain("for select to authenticated using (");
    expect(migration).toContain("sender_auth_id::text = (current_setting('request.jwt.claims', true)::jsonb ->> 'sub')");
    expect(migration).toContain("public.is_conversation_participant(conversation_id)");
    expect(migration).toContain("for select to authenticated using (");
    expect(migration).not.toMatch(/grant\s+.*\s+to\s+anon/i);
  });
});
