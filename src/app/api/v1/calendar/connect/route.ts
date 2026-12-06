import { NextResponse } from "next/server";
import { requireApprovedClinician } from "@/server/auth/guards";
import { calendarAuthorizationUrl } from "@/server/portal/google-calendar";
import { errorResponse, getCorrelationId } from "@/server/errors";

export async function GET(request: Request) {
  const correlationId = getCorrelationId(request);
  try {
    const user = await requireApprovedClinician();
    const { url, state } = calendarAuthorizationUrl(user._id.toString());
    const response = NextResponse.redirect(url);
    response.cookies.set("curalink-calendar-state", state, {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
      path: "/api/v1/calendar", maxAge: 600,
    });
    return response;
  } catch (error) { return errorResponse(error, correlationId); }
}
