import mongoose, { Model, Schema, Types } from "mongoose";

export interface IResearchCitation {
  sourceId: number;
  documentId: string;
  filename: string;
  pageNumber: number;
}
export interface IResearchMessage {
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
  citations: IResearchCitation[];
  retrievedChunks?: number;
}
export interface IResearchConversation {
  clinicianId: Types.ObjectId;
  title: string;
  selectedDocumentIds: string[];
  searchScope: "library" | "selected";
  messages: IResearchMessage[];
  createdAt: Date;
  updatedAt: Date;
}

const CitationSchema = new Schema<IResearchCitation>({
  sourceId: { type: Number, required: true }, documentId: { type: String, required: true },
  filename: { type: String, required: true, maxlength: 255 }, pageNumber: { type: Number, required: true, min: 1 },
}, { _id: false, strict: "throw" });
const MessageSchema = new Schema<IResearchMessage>({
  role: { type: String, enum: ["user", "assistant"], required: true },
  content: { type: String, required: true, maxlength: 20_000 },
  createdAt: { type: Date, required: true, default: Date.now },
  citations: { type: [CitationSchema], default: [] },
  retrievedChunks: { type: Number, min: 0 },
}, { _id: false, strict: "throw" });
const ResearchConversationSchema = new Schema<IResearchConversation>({
  clinicianId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  title: { type: String, required: true, maxlength: 160 },
  selectedDocumentIds: { type: [String], default: [] },
  searchScope: { type: String, enum: ["library", "selected"], default: "library", required: true },
  messages: { type: [MessageSchema], default: [] },
}, { timestamps: true, strict: "throw" });
ResearchConversationSchema.index({ clinicianId: 1, updatedAt: -1 });

export default (mongoose.models.ResearchConversation as Model<IResearchConversation> | undefined)
  ?? mongoose.model<IResearchConversation>("ResearchConversation", ResearchConversationSchema);
