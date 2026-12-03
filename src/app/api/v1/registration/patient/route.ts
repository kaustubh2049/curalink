import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import User from "@/server/models/User";
import PatientProfile from "@/server/models/PatientProfile";
import { requireUser } from "@/server/auth/guards";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireUser();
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
    const profile = await PatientProfile.findOne({ userId: user._id });
    if (profile) {
      throw new AppError(
        "CONFLICT",
        "A patient profile already exists.",
        409,
      );
    }

    const roleUpdate = await User.updateOne(
      { _id: user._id, role: "unassigned" },
      {
        $set: {
          role: "patient",
          onboardingStatus: "complete",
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
    await PatientProfile.create({
      userId: user._id,
      medicalContext: {},
      completionStatus: "incomplete",
    });

    return NextResponse.json(
      { success: true, correlationId, data: { role: "patient" } },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
