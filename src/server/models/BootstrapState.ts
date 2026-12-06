import mongoose, { Model, Schema } from "mongoose";

export interface IBootstrapState { _id: string; completedAt: Date; reviewerId: string; }
const BootstrapStateSchema = new Schema<IBootstrapState>({
  _id: { type: String, required: true },
  completedAt: { type: Date, required: true },
  reviewerId: { type: String, required: true },
}, { versionKey: false });

export default (mongoose.models.BootstrapState as Model<IBootstrapState> | undefined)
  ?? mongoose.model<IBootstrapState>("BootstrapState", BootstrapStateSchema);
