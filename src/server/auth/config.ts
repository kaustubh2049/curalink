import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

import { provisionGoogleUser } from "./provision-user";
import { getAuthEnvironment } from "@/server/validation/env";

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
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user && token.googleSubject) {
        session.user.id = token.googleSubject;
        session.user.googleSubject = token.googleSubject;
      }

      return session;
    },
  },
};
