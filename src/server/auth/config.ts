import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

import { provisionGoogleUser } from "./provision-user";
import { getAuthEnvironment } from "@/server/validation/env";
import { exchangeGoogleIdToken, linkSupabaseIdentity, refreshSupabaseTokens, revokeSupabaseSession } from "./supabase-identity";

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    }),
  ],

  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },

  secret: process.env.NEXTAUTH_SECRET,

  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === "production"
          ? "__Secure-next-auth.session-token"
          : "next-auth.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },

  callbacks: {
    async signIn({ user, profile }) {
      getAuthEnvironment();
      const googleSubject =
        typeof profile?.sub === "string" ? profile.sub : undefined;
      const emailVerified =
        "email_verified" in (profile ?? {}) &&
        (profile as { email_verified?: unknown }).email_verified === true;

      if (!googleSubject || !emailVerified || !user.email || !user.name) {
        return false;
      }

      return provisionGoogleUser({
        googleSubject,
        email: user.email,
        name: user.name,
        image: user.image ?? undefined,
      });
    },

    async jwt({ token, account }) {
      if (account?.provider === "google") {
        token.googleSubject = account.providerAccountId;
        if (typeof account.id_token === "string") {
          try {
            const identity = await exchangeGoogleIdToken(account.id_token);
            await linkSupabaseIdentity(account.providerAccountId, identity.supabaseUserId);
            token.supabaseAuthUserId = identity.supabaseUserId;
            token.supabaseAccessToken = identity.accessToken;
            token.supabaseRefreshToken = identity.refreshToken;
            token.supabaseAccessTokenExpiresAt = identity.expiresAt;
            delete token.supabaseAuthError;
          } catch {
            delete token.supabaseAuthUserId;
            delete token.supabaseAccessToken;
            delete token.supabaseRefreshToken;
            delete token.supabaseAccessTokenExpiresAt;
            token.supabaseAuthError = "messaging_identity_unavailable";
          }
        } else {
          token.supabaseAuthError = "messaging_identity_unavailable";
        }
      }

      if (token.supabaseRefreshToken && (token.supabaseAccessTokenExpiresAt ?? 0) <= Date.now() + 60_000) {
        try {
          const identity = await refreshSupabaseTokens(token.supabaseRefreshToken);
          token.supabaseAuthUserId = identity.supabaseUserId;
          token.supabaseAccessToken = identity.accessToken;
          token.supabaseRefreshToken = identity.refreshToken;
          token.supabaseAccessTokenExpiresAt = identity.expiresAt;
          delete token.supabaseAuthError;
        } catch {
          delete token.supabaseAuthUserId;
          delete token.supabaseAccessToken;
          delete token.supabaseRefreshToken;
          delete token.supabaseAccessTokenExpiresAt;
          token.supabaseAuthError = "messaging_session_expired";
        }
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user && token.googleSubject) {
        session.user.id = token.googleSubject;
        session.user.googleSubject = token.googleSubject;
      }
      if (session.user) {
        session.supabaseAuthUserId = token.supabaseAuthUserId;
        session.supabaseAccessToken = token.supabaseAccessToken;
        session.supabaseAccessTokenExpiresAt = token.supabaseAccessTokenExpiresAt;
        session.supabaseAuthError = token.supabaseAuthError;
      }

      return session;
    },
  },

  events: {
    async signOut({ token }) {
      if (token?.supabaseAccessToken && token?.supabaseRefreshToken) {
        try {
          await revokeSupabaseSession(token.supabaseAccessToken, token.supabaseRefreshToken);
        } catch {
          // NextAuth logout must complete even if Supabase is temporarily unavailable.
        }
      }
    },
  },
};
