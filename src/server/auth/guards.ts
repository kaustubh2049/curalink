import type { HydratedDocument } from "mongoose";
import type { IUser } from "@/server/models/User";
import { getCurrentUser } from "./session";
import { AppError } from "@/server/errors";

export type AuthUser = HydratedDocument<IUser>;

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AppError("UNAUTHENTICATED", "Authentication required.", 401);
  }
  if (user.status === "suspended" || user.status === "deletion_pending") {
    throw new AppError("FORBIDDEN", "This account is not authorized.", 403);
  }
  if (user.status === "deleted") {
    throw new AppError("UNAUTHENTICATED", "Authentication required.", 401);
  }
  return user as AuthUser;
}

export async function requireRole(
  allowedRoles: IUser["role"][],
): Promise<AuthUser> {
  const user = await requireUser();
  if (!allowedRoles.includes(user.role)) {
    throw new AppError("FORBIDDEN", "Insufficient role permissions.", 403);
  }
  if (user.onboardingStatus !== "complete") {
    throw new AppError(
      "FORBIDDEN",
      "Account onboarding must be completed.",
      403,
    );
  }
  return user as AuthUser;
}

export async function requireApprovedClinician(existingUser?: AuthUser): Promise<AuthUser> {
  const user = existingUser ?? await requireRole(["clinician"]);
  if (user.role !== "clinician" || user.onboardingStatus !== "complete") {
    throw new AppError("FORBIDDEN", "Approved clinician access is required.", 403);
  }
  const ClinicianProfile =
    (await import("@/server/models/ClinicianProfile")).default;
  const profile = await ClinicianProfile.findOne({
    userId: user._id,
    verificationStatus: "approved",
  }).lean();
  if (!profile) {
    throw new AppError(
      "FORBIDDEN",
      "Approved clinician access is required.",
      403,
    );
  }
  return user as AuthUser;
}
