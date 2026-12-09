import mongoose, { Model, Schema, Types } from "mongoose";

export type NotificationKind = "appointment" | "appointment_reminder" | "message" | "verification" | "assessment";
export interface INotification {
  recipientId: Types.ObjectId;
  kind: NotificationKind;
  title: string;
  detail: string;
  href: string;
  appointmentId?: Types.ObjectId;
  dedupeKey?: string;
  readAt?: Date;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>({
  recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  kind: { type: String, enum: ["appointment", "appointment_reminder", "message", "verification", "assessment"], required: true },
  title: { type: String, required: true, maxlength: 160 },
  detail: { type: String, required: true, maxlength: 500 },
  href: { type: String, required: true, maxlength: 500 },
  appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment" },
  dedupeKey: { type: String, maxlength: 160 },
  readAt: Date,
}, { timestamps: { createdAt: true, updatedAt: false }, strict: "throw" });

NotificationSchema.index({ recipientId: 1, createdAt: -1 });
NotificationSchema.index({ recipientId: 1, readAt: 1 });
NotificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

export default (mongoose.models.Notification as Model<INotification> | undefined)
  ?? mongoose.model<INotification>("Notification", NotificationSchema);
