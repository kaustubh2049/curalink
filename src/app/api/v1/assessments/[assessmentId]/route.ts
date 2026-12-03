import mongoose from "mongoose";
import { NextResponse } from "next/server";

import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";

import Assessment from "@/server/models/Assessment";

interface RouteContext {
  params: Promise<{ assessmentId: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const correlationId = getCorrelationId(request);

  try {
    const user = await requireRole(["patient"]);

    const { assessmentId } = await context.params;

    if (!mongoose.Types.ObjectId.isValid(assessmentId)) {
      throw new AppError("VALIDATION_ERROR", "Invalid assessment ID.", 400);
    }

    await connectDB();

    const assessment = await Assessment.findOne({
      _id: assessmentId,
      patientId: user._id,
    })
      .select(
        "symptoms inputLanguage preferredLanguage status result createdAt completedAt lastError",
      )
      .lean();

    if (!assessment) {
      throw new AppError("NOT_FOUND", "Assessment not found.", 404);
    }

    return NextResponse.json({
      success: true,
      correlationId,
      data: assessment,
    });
  } catch (error) {
    return errorResponse(error, correlationId);
  }
}
