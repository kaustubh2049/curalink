import mongoose, { Model, Schema, Types } from "mongoose";

export interface ICalendarConnection {
  userId: Types.ObjectId;
  encryptedRefreshToken: string;
  connectedAt: Date;
  scopes: string[];
}

const CalendarConnectionSchema = new Schema<ICalendarConnection>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  encryptedRefreshToken: { type: String, required: true, select: false },
  connectedAt: { type: Date, default: Date.now, required: true },
  scopes: { type: [String], default: [] },
}, { timestamps: true, strict: "throw" });

export default (mongoose.models.CalendarConnection as Model<ICalendarConnection> | undefined)
  ?? mongoose.model<ICalendarConnection>("CalendarConnection", CalendarConnectionSchema);
