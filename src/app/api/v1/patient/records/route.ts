import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/server/db/mongodb";
import { requireRole } from "@/server/auth/guards";
import PatientRecord from "@/server/models/PatientRecord";
import { deletePatientRecordFile, newPatientRecordId, normalizePatientFileName, validatePatientFile, writePatientRecord } from "@/server/portal/patient-records";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";

const maxBytes = 15 * 1024 * 1024;
export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const patient = await requireRole(["patient"]);
    await connectDB();
    const records = await PatientRecord.find({ patientId: patient._id }).select("displayName originalName contentType sizeBytes createdAt").sort({ createdAt: -1 }).lean();
    return NextResponse.json({ success: true, correlationId, data: records.map((record) => ({ id: record._id.toString(), displayName: record.displayName, fileName: record.originalName, contentType: record.contentType, sizeBytes: record.sizeBytes, createdAt: record.createdAt, downloadUrl: `/api/v1/records/${record._id}` })) });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  let storageName: string | undefined;
  try {
    const patient = await requireRole(["patient"]);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("VALIDATION_ERROR", "Choose a PDF, JPEG, or PNG file.", 422);
    if (file.size > maxBytes) throw new AppError("VALIDATION_ERROR", "Records must be 15 MB or smaller.", 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!validatePatientFile(file.type, bytes)) throw new AppError("VALIDATION_ERROR", "The file must be a valid PDF, JPEG, or PNG document.", 422);
    const submittedName = form.get("displayName");
    const displayName = typeof submittedName === "string" ? submittedName.trim().slice(0, 120) : "";
    if (displayName.length < 2) throw new AppError("VALIDATION_ERROR", "Give this record a name.", 422);
    await connectDB();
    storageName = newPatientRecordId();
    await writePatientRecord(storageName, bytes);
    const recordId = new mongoose.Types.ObjectId();
    await PatientRecord.create({ _id: recordId, patientId: patient._id, displayName, originalName: normalizePatientFileName(file.name), contentType: file.type as "application/pdf" | "image/jpeg" | "image/png", sizeBytes: file.size, storageName });
    return NextResponse.json({ success: true, correlationId, data: { id: recordId.toString(), displayName, downloadUrl: `/api/v1/records/${recordId}` } }, { status: 201 });
  } catch (error) {
    if (storageName) await deletePatientRecordFile(storageName).catch(() => undefined);
    return errorResponse(error, correlationId);
  }
}
