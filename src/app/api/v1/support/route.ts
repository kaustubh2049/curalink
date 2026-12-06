import { NextResponse } from "next/server";
import { z } from "zod";
import connectDB from "@/server/db/mongodb";
import { requireRole, requireUser } from "@/server/auth/guards";
import SupportRequest from "@/server/models/SupportRequest";
import Notification from "@/server/models/Notification";
import { AppError, errorResponse, getCorrelationId } from "@/server/errors";
import { readValidatedJson } from "@/server/validation/request";

const schema = z.object({ subject: z.string().trim().min(3).max(160), message: z.string().trim().min(5).max(4000) }).strict();
const replySchema = z.object({ response: z.string().trim().min(2).max(4000), status: z.enum(["open", "resolved"]) }).strict();
export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireUser(); await connectDB();
    if (user.role === "credential_verifier") {
      const items = await SupportRequest.find().sort({ createdAt: -1 }).limit(100).lean();
      return NextResponse.json({ success: true, correlationId, data: items.map((r) => ({ id: r._id.toString(), patientId: r.patientId.toString(), subject: r.subject, message: r.message, status: r.status, response: r.response, createdAt: r.createdAt })) });
    }
    await requireRole(["patient"]);
    const items = await SupportRequest.find({ patientId: user._id }).sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({ success: true, correlationId, data: items.map((r) => ({ id: r._id.toString(), subject: r.subject, message: r.message, status: r.status, response: r.response, createdAt: r.createdAt })) });
  } catch (error) { return errorResponse(error, correlationId); }
}
export async function POST(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const input = await readValidatedJson(request, schema);
    const patient = await requireRole(["patient"]); await connectDB();
    const ticket = await SupportRequest.create({ patientId: patient._id, ...input });
    return NextResponse.json({ success: true, correlationId, data: { id: ticket._id.toString(), status: ticket.status } }, { status: 201 });
  } catch (error) { return errorResponse(error, correlationId); }
}
export async function PATCH(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const reviewer = await requireRole(["credential_verifier"]);
    const input = await readValidatedJson(request, z.object({ id: z.string().regex(/^[a-f\d]{24}$/i), ...replySchema.shape }).strict());
    await connectDB();
    const result = await SupportRequest.findByIdAndUpdate(input.id, { $set: { response: input.response, status: input.status, respondedBy: reviewer._id, respondedAt: new Date() } }, { new: true });
    if (!result) throw new AppError("NOT_FOUND", "Support request not found.", 404);
    await Notification.create({ recipientId: result.patientId, kind: "verification", title: "CuraLink support replied", detail: "A response is available in your support requests.", href: "/patient/support" });
    return NextResponse.json({ success: true, correlationId, data: { status: result.status } });
  } catch (error) { return errorResponse(error, correlationId); }
}
