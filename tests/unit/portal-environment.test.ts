import { afterEach, describe, expect, it } from "vitest";

const keys = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "NEXTAUTH_URL", "NEXTAUTH_SECRET", "CALENDAR_TOKEN_ENCRYPTION_KEY", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"];
const previous = new Map(keys.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const [key, value] of previous) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("independent Calendar configuration", () => {
  it("does not require Supabase credentials to start Calendar OAuth", async () => {
    Object.assign(process.env, {
      GOOGLE_CLIENT_ID: "synthetic-client-id",
      GOOGLE_CLIENT_SECRET: "synthetic-client-secret",
      NEXTAUTH_URL: "https://curalink.example",
      NEXTAUTH_SECRET: "synthetic-nextauth-secret-with-more-than-32-characters",
      CALENDAR_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
    });
    for (const key of keys.slice(5)) delete process.env[key];
    const { getPortalEnvironment } = await import("@/server/portal/environment");
    expect(getPortalEnvironment().GOOGLE_CLIENT_ID).toBe("synthetic-client-id");
  });
});

describe("Supabase Auth messaging configuration", () => {
  it("requires only the project API keys and no app-managed JWT signing key", async () => {
    Object.assign(process.env, {
      NEXT_PUBLIC_SUPABASE_URL: "https://curalink.example.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "synthetic-publishable-key",
      SUPABASE_SECRET_KEY: "synthetic-service-key",
    });
    const { getSupabaseEnvironment } = await import("@/server/portal/environment");
    expect(getSupabaseEnvironment().SUPABASE_SECRET_KEY).toBe("synthetic-service-key");
  });
});
