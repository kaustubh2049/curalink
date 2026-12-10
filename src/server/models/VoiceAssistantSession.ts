import mongoose, { Model, Schema, Types } from "mongoose";

export interface IVoiceAssistantSession {
  sessionId: string;
  patientId: Types.ObjectId;
  assistantId: string;
  expiresAt: Date;
  revokedAt?: Date;
  createdAt: Date;
}

const VoiceAssistantSessionSchema = new Schema<IVoiceAssistantSession>(
  {
    sessionId: { type: String, required: true, unique: true, match: /^[a-f0-9-]{36}$/ },
    patientId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    assistantId: { type: String, required: true, maxlength: 150 },
    expiresAt: { type: Date, required: true, index: true },
    revokedAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false }, strict: "throw" },
);

VoiceAssistantSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const VoiceAssistantSession: Model<IVoiceAssistantSession> =
  mongoose.models.VoiceAssistantSession ??
  mongoose.model<IVoiceAssistantSession>("VoiceAssistantSession", VoiceAssistantSessionSchema);

export default VoiceAssistantSession;
