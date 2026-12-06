import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireApprovedClinician } from "@/server/auth/guards";
import Appointment from "@/server/models/Appointment";
import PatientDataShare from "@/server/models/PatientDataShare";
import PatientRecord from "@/server/models/PatientRecord";
import User from "@/server/models/User";
import { errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const clinician = await requireApprovedClinician();
    await connectDB();
    const shares = await PatientDataShare.find({ clinicianId: clinician._id, recordsShared: true, revokedAt: { $exists: false } }).select("patientId").lean();
    const patientIds = shares.map((share) => share.patientId);
    const [connectedIds, patients] = await Promise.all([
      Appointment.distinct("patientId", { clinicianId: clinician._id, patientId: { $in: patientIds }, status: { $in: ["accepted", "completed"] } }),
      User.find({ _id: { $in: patientIds } }).select("name").lean(),
    ]);
    const connected = new Set(connectedIds.map((id) => id.toString()));
    const names = new Map(patients.map((patient) => [patient._id.toString(), patient.name]));
    const records = await PatientRecord.find({ patientId: { $in: connectedIds } }).select("patientId displayName originalName contentType sizeBytes createdAt").sort({ createdAt: -1 }).lean();
    return NextResponse.json({ success: true, correlationId, data: records.filter((record) => connected.has(record.patientId.toString())).map((record) => ({ id: record._id.toString(), patientId: record.patientId.toString(), patientName: names.get(record.patientId.toString()) ?? "Patient", displayName: record.displayName, fileName: record.originalName, contentType: record.contentType, sizeBytes: record.sizeBytes, createdAt: record.createdAt, downloadUrl: `/api/v1/records/${record._id}` })) });
  } catch (error) { return errorResponse(error, correlationId); }
}
