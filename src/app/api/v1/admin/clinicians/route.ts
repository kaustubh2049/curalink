import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import type { VerificationStatus } from "@/server/models/ClinicianProfile";
import User from "@/server/models/User";
import { requireRole } from "@/server/auth/guards";
import { errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    await requireRole(["credential_verifier"]);
    await connectDB();
    const status = new URL(request.url).searchParams.get("status") ?? "pending";
    const filter: VerificationStatus = ["pending", "approved", "rejected", "suspended"].includes(status) ? status as VerificationStatus : "pending";
    const profiles = await ClinicianProfile.find({ verificationStatus: filter }).sort({ createdAt: 1 }).lean();
    const users = await User.find({ _id: { $in: profiles.map((p) => p.userId) } }).select("email name status").lean();
    const byId = new Map(users.map((u) => [u._id.toString(), u]));
    return NextResponse.json({ success: true, correlationId, data: profiles.map((p) => ({
      id: p.userId.toString(), displayName: p.displayName, email: byId.get(p.userId.toString())?.email,
      qualification: p.qualification, specialty: p.specialty, licenseType: p.licenseType,
      licenseNumber: p.licenseNumber, licenseJurisdiction: p.licenseJurisdiction,
      experienceYears: p.experienceYears, clinicName: p.clinicName, clinicAddress: p.clinicAddress,
      verificationStatus: p.verificationStatus, approvalMetadata: p.approvalMetadata,
    })) });
  } catch (error) { return errorResponse(error, correlationId); }
}
