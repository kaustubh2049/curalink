import mongoose, { Model, Schema, Types } from "mongoose";

export type AppointmentStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "reschedule_requested"
  | "cancelled"
  | "completed";
export type ConsultationType = "online" | "offline";

export interface IAppointment {
  patientId: Types.ObjectId;
  clinicianId: Types.ObjectId;
  type: ConsultationType;
  startAt: Date;
  endAt: Date;
  timezone: string;
  reason: string;
  status: AppointmentStatus;
  rejectionReason?: string;
  proposedStartAt?: Date;
  proposedEndAt?: Date;
  calendarEventId?: string;
  meetUrl?: string;
  clinicAddress?: string;
  acceptanceToken?: string;
  acceptanceStartedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const AppointmentSchema = new Schema<IAppointment>({
  patientId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  clinicianId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  type: { type: String, enum: ["online", "offline"], required: true },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  timezone: { type: String, required: true, maxlength: 64 },
  reason: { type: String, required: true, maxlength: 2000 },
  status: { type: String, enum: ["pending", "accepted", "rejected", "reschedule_requested", "cancelled", "completed"], default: "pending", required: true },
  rejectionReason: { type: String, maxlength: 1000 },
  proposedStartAt: Date,
  proposedEndAt: Date,
  calendarEventId: { type: String, select: false },
  meetUrl: String,
  clinicAddress: String,
  acceptanceToken: String,
  acceptanceStartedAt: Date,
}, { timestamps: true, strict: "throw" });

AppointmentSchema.index({ patientId: 1, startAt: -1 });
AppointmentSchema.index({ clinicianId: 1, status: 1, startAt: 1 });

export default (mongoose.models.Appointment as Model<IAppointment> | undefined)
  ?? mongoose.model<IAppointment>("Appointment", AppointmentSchema);
