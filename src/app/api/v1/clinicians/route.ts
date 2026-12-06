import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import User from "@/server/models/User";
import { requireRole } from "@/server/auth/guards";
import { errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    await requireRole(["patient"]);
    await connectDB();
    const url = new URL(request.url);
    const query = url.searchParams.get("q")?.trim();
    const profiles = await ClinicianProfile.find({ verificationStatus: "approved", directoryVisibility: true })
      .select("userId displayName qualification specialty clinicName clinicAddress contactPhone experienceYears bio feeMinor currency consultationTypes weeklyAvailability")
      .sort({ displayName: 1 }).lean();
    const users = await User.find({ _id: { $in: profiles.map((p) => p.userId) }, status: "active" }).select("_id image").lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const data = profiles.map((p) => ({
      id: p.userId.toString(), displayName: p.displayName, qualification: p.qualification,
      specialty: p.specialty, clinicName: p.clinicName, clinicAddress: p.clinicAddress, contactPhone: p.contactPhone,
      experienceYears: p.experienceYears, bio: p.bio, feeMinor: p.feeMinor,
      currency: p.currency, consultationTypes: p.consultationTypes,
      weeklyAvailability: p.weeklyAvailability,
      image: userMap.get(p.userId.toString())?.image,
    })).filter((p) => !query || `${p.displayName} ${p.specialty} ${p.clinicName ?? ""}`.toLowerCase().includes(query.toLowerCase()));
    return NextResponse.json({ success: true, correlationId, data });
  } catch (error) { return errorResponse(error, correlationId); }
}
