import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import User from "@/server/models/User";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import { requireUser } from "@/server/auth/guards";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";
import { requireConfiguredPrivacyNotice } from "@/server/privacy-notice";
import { z } from "zod";

const clinicianRegistrationSchema = z.object({
  displayName: z.string().trim().min(1),
  specialty: z.string().trim().min(1),
  licenseType: z.string().trim().min(1),
  licenseNumber: z.string().trim().min(1),
  licenseJurisdiction: z.string().trim().min(1),
  privacyNoticeVersion: z.string().trim().min(1),
});

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const input = await readValidatedJson(
      request,
      clinicianRegistrationSchema,
    );
    const user = await requireUser();
    const privacyNotice = requireConfiguredPrivacyNotice();
    if (input.privacyNoticeVersion !== privacyNotice.version) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Privacy notice version does not match the configured notice.",
        422,
      );
    }
    if (user.status !== "active") {
      throw new AppError("FORBIDDEN", "This account is not authorized.", 403);
    }
    if (user.role !== "unassigned") {
      throw new AppError(
        "CONFLICT",
        "A product role has already been assigned.",
        409,
      );
    }

    await connectDB();
    const profile = await ClinicianProfile.findOne({ userId: user._id });
    if (profile) {
      throw new AppError(
        "CONFLICT",
        "A clinician profile already exists.",
        409,
      );
    }

    const roleUpdate = await User.updateOne(
      { _id: user._id, role: "unassigned" },
      {
        $set: {
          role: "clinician",
          onboardingStatus: "complete",
          privacyNoticeVersion: input.privacyNoticeVersion,
          privacyNoticeAcceptedAt: new Date(),
        },
      },
    );
    if (roleUpdate.matchedCount !== 1) {
      throw new AppError(
        "CONFLICT",
        "The account role changed during registration.",
        409,
      );
    }
    await ClinicianProfile.create({
      userId: user._id,
      completionStatus: "complete",
      displayName: input.displayName,
      specialty: input.specialty,
      licenseType: input.licenseType,
      licenseNumber: input.licenseNumber,
      licenseJurisdiction: input.licenseJurisdiction,
      verificationStatus: "pending",
      currency: "INR",
    });

    return NextResponse.json(
      {
        success: true,
        correlationId,
        data: { role: "clinician", verificationStatus: "pending" },
      },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
