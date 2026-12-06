import mongoose from "mongoose";
import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireRole, requireApprovedClinician } from "@/server/auth/guards";
import Appointment from "@/server/models/Appointment";
import PatientDataShare from "@/server/models/PatientDataShare";
import PatientRecord from "@/server/models/PatientRecord";
import { deletePatientRecordFile, readPatientRecord } from "@/server/portal/patient-records";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";

type Context = { params: Promise<{ recordId: string }> };
export async function GET(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireRole(["patient", "clinician"]);
    const { recordId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(recordId)) throw new AppError("VALIDATION_ERROR", "Invalid record id.", 400);
    await connectDB();
    const record = await PatientRecord.findById(recordId).lean();
    if (!record) throw new AppError("NOT_FOUND", "Record not found.", 404);
    if (user.role === "patient") {
      if (!record.patientId.equals(user._id)) throw new AppError("FORBIDDEN", "This record is not available to your account.", 403);
    } else {
      await requireApprovedClinician();
      const connected = await Appointment.exists({ patientId: record.patientId, clinicianId: user._id, status: { $in: ["accepted", "completed"] } });
      const permission = await PatientDataShare.exists({ patientId: record.patientId, clinicianId: user._id, recordsShared: true, revokedAt: { $exists: false } });
      if (!connected || !permission) throw new AppError("FORBIDDEN", "The patient has not shared medical records with you.", 403);
    }
    const bytes = await readPatientRecord(record.storageName);
    const filename = encodeURIComponent(record.originalName).replace(/['()]/g, encodeURIComponent);
    return new Response(bytes, { headers: { "content-type": record.contentType, "content-length": String(bytes.length), "content-disposition": `attachment; filename*=UTF-8''${filename}`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function DELETE(request: Request, context: Context) {
  const correlationId = getCorrelationId(request);
  try {
    const patient = await requireRole(["patient"]);
    const { recordId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(recordId)) throw new AppError("VALIDATION_ERROR", "Invalid record id.", 400);
    await connectDB();
    const record = await PatientRecord.findOne({ _id: recordId, patientId: patient._id });
    if (!record) throw new AppError("NOT_FOUND", "Record not found.", 404);
    await deletePatientRecordFile(record.storageName);
    await record.deleteOne();
    return NextResponse.json({ success: true, correlationId, data: { deleted: true } });
  } catch (error) { return errorResponse(error, correlationId); }
}
