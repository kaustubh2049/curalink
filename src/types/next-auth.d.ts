import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      googleSubject: string;
    } & DefaultSession["user"];
    supabaseAuthUserId?: string;
    supabaseAccessToken?: string;
    supabaseAccessTokenExpiresAt?: number;
    supabaseAuthError?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    googleSubject?: string;
    supabaseAuthUserId?: string;
    supabaseAccessToken?: string;
    supabaseRefreshToken?: string;
    supabaseAccessTokenExpiresAt?: number;
    supabaseAuthError?: string;
  }
}
