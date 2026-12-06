import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import ClinicianProfile from "@/server/models/ClinicianProfile";
import { exchangeCalendarCode, verifyCalendarState } from "@/server/portal/google-calendar";
import { getPortalEnvironment } from "@/server/portal/environment";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const [userId, , signature] = state.split(".");
  const cookieValue = request.headers.get("cookie")?.split(";").map((v) => v.trim()).find((v) => v.startsWith("curalink-calendar-state="))?.slice("curalink-calendar-state=".length);
  let cookie = "";
  try { cookie = cookieValue ? decodeURIComponent(cookieValue) : ""; } catch { /* Invalid OAuth state cookies fail closed. */ }
  const user = await getCurrentUser();
  const base = new URL("/clinician/settings", getPortalEnvironment().NEXTAUTH_URL);
  const redirect = (status: string) => {
    base.searchParams.set("calendar", status);
    const response = NextResponse.redirect(base);
    response.cookies.delete("curalink-calendar-state");
    return response;
  };
  if (!user || user.role !== "clinician" || user._id.toString() !== userId || !verifyCalendarState(state.split(".").slice(0, 2).join("."), signature) || cookie !== state) return redirect("error");
  const code = url.searchParams.get("code");
  if (!code || url.searchParams.has("error")) return redirect("error");
  try {
    const approved = await ClinicianProfile.exists({ userId: user._id, verificationStatus: "approved" });
    if (!approved) return redirect("error");
    await exchangeCalendarCode(code, user._id.toString());
    return redirect("connected");
  } catch {
    return redirect("error");
  }
}
