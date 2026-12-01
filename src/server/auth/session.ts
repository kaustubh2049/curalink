import { getServerSession } from "next-auth";

import { authOptions } from "./config";
import connectDB from "@/server/db/mongodb";
import User from "@/server/models/User";
import type { IUser } from "@/server/models/User";

export async function getCurrentUser(): Promise<IUser | null> {
  const session = await getServerSession(authOptions);

  if (!session?.user?.googleSubject) {
    return null;
  }

  await connectDB();

  const user = await User.findOne({
    googleSubject: session.user.googleSubject,
  });

  return user;
}
