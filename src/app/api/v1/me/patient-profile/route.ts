import { NextResponse } from "next/server";

import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import PatientProfile from "@/server/models/PatientProfile";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";
import { patientProfileUpdateSchema } from "@/server/validation/schemas";
import { calculatePatientProfileCompletionStatus } from "@/server/profiles/completion";

export async function PATCH(request: Request) {
  const correlationId = getCorrelationId(request);

  try {
    const input = await readValidatedJson(request, patientProfileUpdateSchema);

    const user = await requireRole(["patient"]);

    await connectDB();

    const updates: Record<string, unknown> = {};

    if (input.locale !== undefined) {
      updates.locale = input.locale;
    }

    if (input.region !== undefined) {
      updates.region = input.region;
    }

    if (input.medicalContext !== undefined) {
      for (const [key, value] of Object.entries(input.medicalContext)) {
        updates[`medicalContext.${key}`] = value;
      }
    }

    const profile = await PatientProfile.findOneAndUpdate(
      { userId: user._id },
      { $set: updates },
      {
        returnDocument: "after",
        runValidators: true,
      },
    ).select("locale region medicalContext completionStatus");

    if (!profile) {
      throw new AppError("NOT_FOUND", "Patient profile not found.", 404);
    }

    profile.completionStatus =
      calculatePatientProfileCompletionStatus(profile);

    await profile.save();

    return NextResponse.json(
      {
        success: true,
        correlationId,
        data: {
          locale: profile.locale,
          region: profile.region,
          medicalContext: profile.medicalContext,
          completionStatus: profile.completionStatus,
        },
      },
      { status: 200 },
    );
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
