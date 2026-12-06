import { NextResponse } from "next/server";

import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";
import { clinicianProfileUpdateSchema } from "@/server/validation/schemas";
import { calculateClinicianProfileCompletionStatus } from "@/server/profiles/completion";

export async function PATCH(request: Request) {
  const correlationId = getCorrelationId(request);

  try {
    const input = await readValidatedJson(
      request,
      clinicianProfileUpdateSchema,
    );

    const user = await requireRole(["clinician"]);

    await connectDB();

    const profile = await ClinicianProfile.findOneAndUpdate(
      { userId: user._id },
      { $set: input },
      {
        returnDocument: "after",
        runValidators: true,
      },
    ).select(
      "displayName specialty licenseType licenseNumber " +
        "qualification clinicName clinicAddress contactPhone consultationTypes " +
        "licenseJurisdiction verificationStatus completionStatus " +
        "experienceYears bio feeMinor currency weeklyAvailability",
    );

    if (!profile) {
      throw new AppError("NOT_FOUND", "Clinician profile not found.", 404);
    }

    profile.completionStatus =
      calculateClinicianProfileCompletionStatus(profile);

    await profile.save();

    return NextResponse.json(
      {
        success: true,
        correlationId,
        data: {
          displayName: profile.displayName,
          qualification: profile.qualification,
          specialty: profile.specialty,
          clinicName: profile.clinicName,
          clinicAddress: profile.clinicAddress,
          contactPhone: profile.contactPhone,
          consultationTypes: profile.consultationTypes,
          licenseType: profile.licenseType,
          licenseNumber: profile.licenseNumber,
          licenseJurisdiction: profile.licenseJurisdiction,
          verificationStatus: profile.verificationStatus,
          completionStatus: profile.completionStatus,
          experienceYears: profile.experienceYears,
          bio: profile.bio,
          feeMinor: profile.feeMinor,
          currency: profile.currency,
          weeklyAvailability: profile.weeklyAvailability,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
