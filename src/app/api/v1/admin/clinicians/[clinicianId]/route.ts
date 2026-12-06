import mongoose from "mongoose";
import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import Notification from "@/server/models/Notification";
import { requireRole } from "@/server/auth/guards";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";
import { verificationDecisionSchema } from "@/server/portal/validation";

export async function PATCH(request: Request, context: { params: Promise<{ clinicianId: string }> }) {
  const correlationId = getCorrelationId(request);
  try {
    const reviewer = await requireRole(["credential_verifier"]);
    const input = await readValidatedJson(request, verificationDecisionSchema);
    const { clinicianId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(clinicianId)) throw new AppError("VALIDATION_ERROR", "Invalid clinician id.", 400);
    await connectDB();
    const profile = await ClinicianProfile.findOne({ userId: clinicianId });
    if (!profile) throw new AppError("NOT_FOUND", "Clinician application not found.", 404);
    profile.verificationStatus = input.decision;
    profile.directoryVisibility = input.decision === "approved";
    profile.approvalMetadata = {
      verifierUserId: reviewer._id,
      registryChecked: input.registryChecked,
      checkedAt: new Date(),
      decision: input.decision,
      rejectionReason: input.decision === "rejected" ? input.reason : undefined,
      reasonCode: input.decision === "rejected" ? "manual_rejection" : undefined,
      credentialExpiresAt: input.credentialExpiresAt,
    };
    await profile.save();
    const href = "/clinician/profile";
    await Notification.create({
      recipientId: profile.userId, kind: "verification",
      title: `Clinician application ${input.decision}`,
      detail: input.decision === "rejected" ? `Reason: ${input.reason}` : `Your clinician application was ${input.decision}.`, href,
    });
    return NextResponse.json({ success: true, correlationId, data: { verificationStatus: profile.verificationStatus } });
  } catch (error) { return errorResponse(error, correlationId); }
}
