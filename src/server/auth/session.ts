import { getServerSession } from "next-auth";

import { authOptions } from "./config";
import connectDB from "@/server/db/mongodb";
import User from "@/server/models/User";
import type { IUser } from "@/server/models/User";
import { AppError } from "@/server/errors";

interface SupabaseMessagingIdentity {
  userId: string;
  accessToken: string;
  expiresAt: number;
}

const messagingIdentities = new WeakMap<object, SupabaseMessagingIdentity>();

export function getMessagingIdentity(user: IUser): SupabaseMessagingIdentity {
  const identity = messagingIdentities.get(user);
  if (!identity || user.supabaseAuthUserId !== identity.userId) {
    throw new AppError("UNAUTHENTICATED", "Sign out and sign in again to connect secure messaging.", 401);
  }
  return identity;
}

export async function getCurrentUser(): Promise<IUser | null> {
  const session = await getServerSession(authOptions);

  if (!session?.user?.googleSubject) {
    return null;
  }

  await connectDB();

  const user = await User.findOne({
    googleSubject: session.user.googleSubject,
  });

  if (user && session.supabaseAuthUserId && session.supabaseAccessToken && session.supabaseAccessTokenExpiresAt) {
    messagingIdentities.set(user, {
      userId: session.supabaseAuthUserId,
      accessToken: session.supabaseAccessToken,
      expiresAt: session.supabaseAccessTokenExpiresAt,
    });
  }

  return user;
}
