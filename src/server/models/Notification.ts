import mongoose, { Model, Schema, Types } from "mongoose";

export type NotificationKind = "appointment" | "message" | "verification" | "assessment";
export interface INotification {
  recipientId: Types.ObjectId;
  kind: NotificationKind;
  title: string;
  detail: string;
  href: string;
  readAt?: Date;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>({
  recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  kind: { type: String, enum: ["appointment", "message", "verification", "assessment"], required: true },
  title: { type: String, required: true, maxlength: 160 },
  detail: { type: String, required: true, maxlength: 500 },
  href: { type: String, required: true, maxlength: 500 },
  readAt: Date,
}, { timestamps: { createdAt: true, updatedAt: false }, strict: "throw" });

NotificationSchema.index({ recipientId: 1, createdAt: -1 });
NotificationSchema.index({ recipientId: 1, readAt: 1 });

export default (mongoose.models.Notification as Model<INotification> | undefined)
  ?? mongoose.model<INotification>("Notification", NotificationSchema);
