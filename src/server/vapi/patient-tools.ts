import mongoose from "mongoose";
import { z } from "zod";

import { symptomAssessmentCreateSchema } from "@/server/validation/schemas";
import { AI_PROCESSING_CONSENT_VERSION } from "@/lib/ai-consent";
import Assessment from "@/server/models/Assessment";
import Appointment from "@/server/models/Appointment";
import AppointmentSlot from "@/server/models/AppointmentSlot";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import PatientProfile from "@/server/models/PatientProfile";
import PatientRecord from "@/server/models/PatientRecord";
import User from "@/server/models/User";
import type { IUser } from "@/server/models/User";
import { appointmentCreateSchema } from "@/server/portal/validation";
import { assertAppointmentAvailability } from "@/server/portal/appointments";
import { getScheduledStarts } from "@/server/portal/appointments";

const emptyArgs = z.object({}).strict();
const assessmentStatusArgs = z.object({ assessmentId: z.string().min(1).max(64) }).strict();
const doctorListArgs = z.object({ query: z.string().trim().max(100).optional() }).strict();
const appointmentDetailsArgs = z.object({ appointmentId: z.string().min(1).max(64) }).strict();
const appointmentActionArgs = z.object({ appointmentId: z.string().regex(/^[a-f\d]{24}$/i), action: z.enum(["cancel", "accept_reschedule"]) }).strict();
const clinicianAvailabilityArgs = z.object({ clinicianId: z.string().regex(/^[a-f\d]{24}$/i), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();

export const voiceToolNames = [
  "get_patient_profile",
  "get_assessment_history",
  "get_assessment_status",
  "get_doctor_list",
  "get_doctor_availability",
  "get_appointments",
  "get_appointment_details",
  "get_medical_records",
] as const;

export type VoiceToolName = (typeof voiceToolNames)[number];

export interface VoiceToolContext {
  patient: Pick<IUser, "_id" | "name" | "role" | "status" | "aiProcessingConsentVersion" | "aiProcessingConsentAcceptedAt" | "aiProcessingConsentRevokedAt">;
}

export async function executePatientVoiceTool(
  name: string,
  rawArguments: unknown,
  context: VoiceToolContext,
): Promise<unknown> {
  const { patient } = context;
  if (name === "get_patient_profile") {
    emptyArgs.parse(rawArguments);
    const profile = await PatientProfile.findOne({ userId: patient._id })
      .select("locale region completionStatus")
      .lean();
    return { name: patient.name, locale: profile?.locale ?? null, region: profile?.region ?? null, profileComplete: profile?.completionStatus === "complete" };
  }

  if (name === "get_assessment_history") {
    emptyArgs.parse(rawArguments);
    const assessments = await Assessment.find({ patientId: patient._id })
      .select("status symptoms.primary symptoms.severity createdAt completedAt result.urgency")
      .sort({ createdAt: -1 })
      .limit(10)
      .lean();
    return assessments.map((assessment) => ({
      assessmentId: assessment._id.toString(),
      primarySymptom: assessment.symptoms.primary,
      severity: assessment.symptoms.severity,
      status: assessment.status,
      urgency: assessment.result?.urgency ?? null,
      createdAt: assessment.createdAt.toISOString(),
      completedAt: assessment.completedAt?.toISOString() ?? null,
    }));
  }

  if (name === "get_assessment_status") {
    const args = assessmentStatusArgs.parse(rawArguments);
    if (!mongoose.Types.ObjectId.isValid(args.assessmentId)) return { found: false };
    const assessment = await Assessment.findOne({ _id: args.assessmentId, patientId: patient._id })
      .select("status createdAt completedAt result.summary result.urgency result.urgencyReason result.possibleExplanations result.warningSigns result.recommendations result.disclaimer")
      .lean();
    if (!assessment) return { found: false };
    return {
      assessmentId: assessment._id.toString(),
      status: assessment.status,
      createdAt: assessment.createdAt.toISOString(),
      completedAt: assessment.completedAt?.toISOString() ?? null,
      report: assessment.result ? {
        summary: assessment.result.summary,
        urgency: assessment.result.urgency,
        urgencyReason: assessment.result.urgencyReason,
        possibleExplanations: assessment.result.possibleExplanations,
        warningSigns: assessment.result.warningSigns,
        recommendations: assessment.result.recommendations,
        disclaimer: assessment.result.disclaimer,
      } : null,
    };
  }

  if (name === "get_doctor_list") {
    const { query } = doctorListArgs.parse(rawArguments);
    const clinicians = await ClinicianProfile.find({ verificationStatus: "approved", directoryVisibility: true })
      .select("userId displayName qualification specialty clinicName experienceYears feeMinor currency consultationTypes")
      .sort({ displayName: 1 })
      .limit(100)
      .lean();
    const matching = clinicians.filter((doctor) => !query || `${doctor.displayName} ${doctor.specialty} ${doctor.clinicName ?? ""}`.toLowerCase().includes(query.toLowerCase())).slice(0, 10);
    const activeIds = await User.distinct("_id", { _id: { $in: matching.map((doctor) => doctor.userId) }, role: "clinician", status: "active" });
    const active = new Set(activeIds.map((id) => id.toString()));
    return matching.filter((doctor) => active.has(doctor.userId.toString())).map((doctor) => ({
      id: doctor.userId.toString(),
      name: doctor.displayName,
      qualification: doctor.qualification ?? null,
      specialty: doctor.specialty,
      clinic: doctor.clinicName ?? null,
      experienceYears: doctor.experienceYears ?? null,
      feeMinor: doctor.feeMinor ?? null,
      currency: doctor.currency,
      consultationTypes: doctor.consultationTypes,
    }));
  }

  if (name === "get_doctor_availability") {
    const args = clinicianAvailabilityArgs.parse(rawArguments);
    const parsedDate = new Date(`${args.date}T00:00:00Z`);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== args.date) throw new z.ZodError([{ code: "custom", path: ["date"], message: "Use a real calendar date." }]);
    const profile = await ClinicianProfile.findOne({ userId: args.clinicianId, verificationStatus: "approved", directoryVisibility: true }).select("weeklyAvailability consultationTypes").lean();
    const activeClinician = await User.findOne({ _id: args.clinicianId, role: "clinician", status: "active" }).select("_id");
    if (!profile || !activeClinician) return { found: false, slots: [] };
    const candidates = getScheduledStarts(profile as never, args.date);
    if (!candidates.length) return { found: true, slots: [] };
    const [held, existing] = await Promise.all([
      AppointmentSlot.find({ clinicianId: args.clinicianId, startsAt: { $gte: candidates[0].startAt, $lt: candidates[candidates.length - 1].endAt } }).select("startsAt").lean(),
      Appointment.find({ clinicianId: args.clinicianId, status: { $in: ["pending", "accepted", "reschedule_requested"] }, startAt: { $lt: candidates[candidates.length - 1].endAt }, endAt: { $gt: candidates[0].startAt } }).select("startAt endAt proposedStartAt proposedEndAt").lean(),
    ]);
    const heldTimes = new Set(held.map((slot) => slot.startsAt.getTime()));
    const slots = candidates.filter((candidate) => {
      for (let at = candidate.startAt.getTime(); at < candidate.endAt.getTime(); at += 15 * 60_000) if (heldTimes.has(at)) return false;
      return !existing.some((appointment) => (candidate.startAt < appointment.endAt && candidate.endAt > appointment.startAt) || Boolean(appointment.proposedStartAt && appointment.proposedEndAt && candidate.startAt < appointment.proposedEndAt && candidate.endAt > appointment.proposedStartAt));
    }).map((slot) => ({ startAt: slot.startAt.toISOString(), endAt: slot.endAt.toISOString(), timezone: slot.timezone, durationMinutes: slot.durationMinutes }));
    return { found: true, date: args.date, slots };
  }

  if (name === "get_appointments") {
    emptyArgs.parse(rawArguments);
    const appointments = await Appointment.find({ patientId: patient._id })
      .sort({ startAt: -1 })
      .limit(20)
      .lean();
    const clinicianIds = [...new Set(appointments.map((appointment) => appointment.clinicianId.toString()))].map((id) => new mongoose.Types.ObjectId(id));
    const clinicians = await ClinicianProfile.find({ userId: { $in: clinicianIds } }).select("userId displayName specialty").lean();
    const byId = new Map(clinicians.map((clinician) => [clinician.userId.toString(), clinician]));
    return appointments.map((appointment) => ({
      id: appointment._id.toString(),
      clinician: byId.get(appointment.clinicianId.toString())?.displayName ?? "Clinician",
      specialty: byId.get(appointment.clinicianId.toString())?.specialty ?? null,
      type: appointment.type,
      startAt: appointment.startAt.toISOString(),
      endAt: appointment.endAt.toISOString(),
      timezone: appointment.timezone,
      status: appointment.status,
    }));
  }

  if (name === "get_appointment_details") {
    const args = appointmentDetailsArgs.parse(rawArguments);
    if (!mongoose.Types.ObjectId.isValid(args.appointmentId)) return { found: false };
    const appointment = await Appointment.findOne({ _id: args.appointmentId, patientId: patient._id }).lean();
    if (!appointment) return { found: false };
    const clinician = await ClinicianProfile.findOne({ userId: appointment.clinicianId }).select("displayName specialty clinicAddress").lean();
    return {
      id: appointment._id.toString(),
      clinician: clinician?.displayName ?? "Clinician",
      specialty: clinician?.specialty ?? null,
      type: appointment.type,
      startAt: appointment.startAt.toISOString(),
      endAt: appointment.endAt.toISOString(),
      timezone: appointment.timezone,
      status: appointment.status,
      proposedStartAt: appointment.proposedStartAt?.toISOString() ?? null,
      proposedEndAt: appointment.proposedEndAt?.toISOString() ?? null,
      clinicAddress: appointment.type === "offline" ? clinician?.clinicAddress ?? null : null,
      hasMeetingLink: Boolean(appointment.meetUrl),
    };
  }

  if (name === "prepare_appointment_booking") {
    const submission = appointmentCreateSchema.parse(rawArguments);
    const clinician = await ClinicianProfile.findOne({ userId: submission.clinicianId, verificationStatus: "approved", directoryVisibility: true });
    const clinicianUser = await User.findOne({ _id: submission.clinicianId, role: "clinician", status: "active" }).select("_id");
    if (!clinician || !clinicianUser) return { ready: false, message: "That clinician is not currently available in CuraLink's approved directory." };
    assertAppointmentAvailability(clinician, submission);
    const conflict = await Appointment.exists({ clinicianId: submission.clinicianId, status: { $in: ["pending", "accepted", "reschedule_requested"] }, startAt: { $lt: submission.endAt }, endAt: { $gt: submission.startAt } });
    if (conflict) return { ready: false, message: "That slot is no longer available. Please choose another published slot." };
    return {
      ready: true,
      status: "awaiting_patient_confirmation",
      message: "This is only a booking preview. Wait for the patient to confirm in CuraLink before submitting.",
      booking: { ...submission, startAt: submission.startAt.toISOString(), endAt: submission.endAt.toISOString(), clinicianName: clinician.displayName },
    };
  }

  if (name === "prepare_appointment_action") {
    const args = appointmentActionArgs.parse(rawArguments);
    const appointment = await Appointment.findOne({ _id: args.appointmentId, patientId: patient._id }).lean();
    if (!appointment) return { ready: false, message: "That appointment was not found for this patient." };
    const allowed = args.action === "cancel"
      ? ["pending", "accepted", "reschedule_requested"].includes(appointment.status) && (appointment.status === "pending" || appointment.startAt > new Date())
      : appointment.status === "reschedule_requested" && Boolean(appointment.proposedStartAt && appointment.proposedEndAt);
    if (!allowed) return { ready: false, message: "That appointment cannot perform the requested action in its current status." };
    const clinician = await ClinicianProfile.findOne({ userId: appointment.clinicianId }).select("displayName specialty").lean();
    return {
      ready: true,
      status: "awaiting_patient_confirmation",
      message: "No appointment change has been made. Wait for the patient to confirm in CuraLink.",
      action: args.action,
      appointment: { id: appointment._id.toString(), clinician: clinician?.displayName ?? "Clinician", startAt: (args.action === "accept_reschedule" ? appointment.proposedStartAt! : appointment.startAt).toISOString(), endAt: (args.action === "accept_reschedule" ? appointment.proposedEndAt! : appointment.endAt).toISOString(), timezone: appointment.timezone },
    };
  }

  if (name === "get_medical_records") {
    emptyArgs.parse(rawArguments);
    const records = await PatientRecord.find({ patientId: patient._id })
      .select("displayName contentType sizeBytes createdAt")
      .sort({ createdAt: -1 })
      .limit(30)
      .lean();
    return records.map((record) => ({
      name: record.displayName,
      type: record.contentType,
      sizeBytes: record.sizeBytes,
      createdAt: record.createdAt.toISOString(),
    }));
  }

  if (name === "start_assessment") {
    const submission = symptomAssessmentCreateSchema.parse(rawArguments);
    const acceptedAt = patient.aiProcessingConsentAcceptedAt?.getTime() ?? 0;
    const revokedAt = patient.aiProcessingConsentRevokedAt?.getTime() ?? 0;
    if (acceptedAt <= revokedAt || patient.aiProcessingConsentVersion !== AI_PROCESSING_CONSENT_VERSION) {
      return { ready: false, reason: "AI assessment consent is not enabled. Ask the patient to open Symptom Assessment and review its consent." };
    }
    return {
      ready: true,
      status: "awaiting_patient_confirmation",
      message: "The submission is not created yet. Show the patient the summary below and wait for their explicit confirmation button before calling the existing assessment submission API.",
      submission,
    };
  }

  throw new Error("Unsupported CuraLink voice tool.");
}
