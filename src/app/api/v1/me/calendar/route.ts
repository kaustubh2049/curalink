import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import CalendarConnection from "@/server/models/CalendarConnection";
import { requireApprovedClinician } from "@/server/auth/guards";
import { revokeCalendarConnection } from "@/server/portal/google-calendar";
import { errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireApprovedClinician();
    await connectDB();
    const connection = await CalendarConnection.findOne({ userId: user._id }).select("connectedAt scopes").lean();
    return NextResponse.json({ success: true, correlationId, data: { connected: Boolean(connection), connectedAt: connection?.connectedAt ?? null, scopes: connection?.scopes ?? [] } });
  } catch (error) { return errorResponse(error, correlationId); }
}

export async function DELETE(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireApprovedClinician();
    await connectDB();
    await revokeCalendarConnection(user._id.toString());
    return NextResponse.json({ success: true, correlationId, data: { connected: false } });
  } catch (error) { return errorResponse(error, correlationId); }
}
