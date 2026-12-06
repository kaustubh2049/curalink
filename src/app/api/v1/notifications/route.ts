import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import { requireUser } from "@/server/auth/guards";
import Notification from "@/server/models/Notification";
import { errorResponse, getCorrelationId } from "@/server/errors";
import { notificationReadSchema } from "@/server/portal/validation";
import { readValidatedJson } from "@/server/validation/request";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireUser();
    await connectDB();
    const unreadOnly = new URL(request.url).searchParams.get("unread") === "true";
    const filter = { recipientId: user._id, ...(unreadOnly ? { readAt: { $exists: false } } : {}) };
    const [items, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(100).lean(),
      Notification.countDocuments({ recipientId: user._id, readAt: { $exists: false } }),
    ]);
    return NextResponse.json({ success: true, correlationId, data: { items: items.map((n) => ({ id: n._id.toString(), kind: n.kind, title: n.title, detail: n.detail, href: n.href, read: Boolean(n.readAt), createdAt: n.createdAt })), unreadCount } });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function PATCH(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireUser();
    const body = await readValidatedJson(request, notificationReadSchema);
    await connectDB();
    const filter = body.all === true ? { recipientId: user._id, readAt: { $exists: false } } : { _id: body.id, recipientId: user._id };
    await Notification.updateMany(filter, { $set: { readAt: new Date() } });
    return NextResponse.json({ success: true, correlationId, data: { updated: true } });
  } catch (error) { return errorResponse(error, correlationId); }
}
