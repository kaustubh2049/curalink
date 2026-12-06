import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireApprovedClinician } from "@/server/auth/guards";
import Appointment from "@/server/models/Appointment";
import PatientDataShare from "@/server/models/PatientDataShare";
import User from "@/server/models/User";
import { errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    await connectDB();
    const appointments = await Appointment.find({ clinicianId: clinician._id, status: { $in: ["accepted", "completed"] } }).select("patientId startAt status").sort({ startAt: -1 }).lean();
    const ids = [...new Set(appointments.map((a) => a.patientId.toString()))];
    const [patients, shares] = await Promise.all([
      User.find({ _id: { $in: ids } }).select("_id name").lean(),
      PatientDataShare.find({ clinicianId: clinician._id, patientId: { $in: ids }, revokedAt: { $exists: false } }).select("patientId profileShared recordsShared").lean(),
    ]);
    const byId = new Map(patients.map((p) => [p._id.toString(), p.name]));
    const shareByPatient = new Map(shares.map((s) => [s.patientId.toString(), s]));
    const latest = new Map<string, (typeof appointments)[number]>();
    for (const a of appointments) if (!latest.has(a.patientId.toString())) latest.set(a.patientId.toString(), a);
    const q = new URL(request.url).searchParams.get("q")?.toLowerCase();
    return NextResponse.json({ success: true, correlationId, data: [...latest.entries()].map(([id, a]) => ({ id, name: byId.get(id) ?? "Patient", connectedAt: a.startAt, profileShared: shareByPatient.get(id)?.profileShared ?? false, recordsShared: shareByPatient.get(id)?.recordsShared ?? false })).filter((p) => !q || `${p.name} ${p.id}`.toLowerCase().includes(q)) });
  } catch (error) { return errorResponse(error, correlationId); }
}
