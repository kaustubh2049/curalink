import mongoose, { Model, Schema, Types } from "mongoose";

export interface IAppointmentSlot {
  clinicianId: Types.ObjectId;
  appointmentId: Types.ObjectId;
  startsAt: Date;
}

const AppointmentSlotSchema = new Schema<IAppointmentSlot>({
  clinicianId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", required: true },
  startsAt: { type: Date, required: true },
}, { timestamps: true });

AppointmentSlotSchema.index({ clinicianId: 1, startsAt: 1 }, { unique: true });
AppointmentSlotSchema.index({ appointmentId: 1 });

export default (mongoose.models.AppointmentSlot as Model<IAppointmentSlot> | undefined)
  ?? mongoose.model<IAppointmentSlot>("AppointmentSlot", AppointmentSlotSchema);
