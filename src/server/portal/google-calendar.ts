import { createCipheriv, createDecipheriv, createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import CalendarConnection from "@/server/models/CalendarConnection";
import { getPortalEnvironment } from "./environment";
import { AppError } from "@/server/errors";

function encryptionKey() {
  const key = Buffer.from(getPortalEnvironment().CALENDAR_TOKEN_ENCRYPTION_KEY, "base64");
  if (key.length !== 32) throw new Error("CALENDAR_TOKEN_ENCRYPTION_KEY must decode to 32 bytes.");
  return key;
}
export function encryptRefreshToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((v) => v.toString("base64url")).join(".");
}
function decryptRefreshToken(value: string) {
  const [ivText, tagText, dataText] = value.split(".");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataText, "base64url")), decipher.final()]).toString("utf8");
}

export function signCalendarState(payload: string) {
  return createHmac("sha256", process.env.NEXTAUTH_SECRET ?? "").update(payload).digest("base64url");
}
export function verifyCalendarState(value: string, signature: string) {
  const expected = Buffer.from(signCalendarState(value));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function calendarAuthorizationUrl(userId: string) {
  const env = getPortalEnvironment();
  const payload = `${userId}.${randomBytes(24).toString("base64url")}`;
  const state = `${payload}.${signCalendarState(payload)}`;
  const callback = `${env.NEXTAUTH_URL.replace(/\/$/, "")}/api/v1/calendar/callback`;
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: callback,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/calendar.events",
    access_type: "offline",
    prompt: "consent",
    state,
    include_granted_scopes: "true",
  }).toString();
  return { url: url.toString(), state };
}

async function tokenRequest(body: URLSearchParams) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body,
    cache: "no-store",
  });
  if (!response.ok) throw new AppError("DEPENDENCY_UNAVAILABLE", "Google Calendar authorization failed.", 502);
  return await response.json() as { access_token: string; refresh_token?: string; scope?: string; expires_in?: number };
}

export async function exchangeCalendarCode(code: string, userId: string) {
  const env = getPortalEnvironment();
  const callback = `${env.NEXTAUTH_URL.replace(/\/$/, "")}/api/v1/calendar/callback`;
  const tokens = await tokenRequest(new URLSearchParams({
    code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: callback, grant_type: "authorization_code",
  }));
  if (!tokens.refresh_token) throw new AppError("DEPENDENCY_UNAVAILABLE", "Google did not return offline access. Reconnect and approve Calendar access.", 502);
  await CalendarConnection.findOneAndUpdate({ userId }, {
    $set: { encryptedRefreshToken: encryptRefreshToken(tokens.refresh_token), scopes: (tokens.scope ?? "").split(" "), connectedAt: new Date() },
  }, { upsert: true, runValidators: true });
}

async function accessToken(userId: string) {
  const connection = await CalendarConnection.findOne({ userId }).select("+encryptedRefreshToken");
  if (!connection) throw new AppError("CONFLICT", "Connect Google Calendar before accepting an online appointment.", 409);
  const env = getPortalEnvironment();
  const tokens = await tokenRequest(new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
    refresh_token: decryptRefreshToken(connection.encryptedRefreshToken), grant_type: "refresh_token",
  }));
  return tokens.access_token;
}

function meetUrl(event: GoogleEvent) {
  return event.hangoutLink ?? event.conferenceData?.entryPoints?.find((point) => point.entryPointType === "video")?.uri;
}
interface GoogleEvent {
  id?: string; status?: string; hangoutLink?: string;
  conferenceData?: { conferenceSolution?: { key?: { type?: string } }; createRequest?: { status?: { statusCode?: string } }; entryPoints?: { entryPointType?: string; uri?: string }[] };
}
async function calendarRequest<T>(userId: string, path: string, init: RequestInit = {}): Promise<T> {
  const token = await accessToken(userId);
  const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events${path}`, {
    ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init.headers }, cache: "no-store",
  });
  if (!response.ok) throw new AppError("DEPENDENCY_UNAVAILABLE", "Google Calendar could not complete this appointment operation.", 502);
  return response.status === 204 ? ({} as T) : await response.json() as T;
}

function stableEventId(appointmentId: string) {
  return createHash("sha256").update(`curalink:${appointmentId}`).digest("hex");
}
export async function createCalendarEvent(input: {
  userId: string; appointmentId: string; type: "online" | "offline";
  startAt: Date; endAt: Date; timezone: string; clinicAddress?: string;
  patientEmail: string; clinicianEmail: string;
}) {
  const eventId = stableEventId(input.appointmentId);
  const resource = {
    id: eventId,
    summary: input.type === "online" ? "CuraLink online consultation" : "CuraLink clinic appointment",
    location: input.type === "offline" ? input.clinicAddress : undefined,
    start: { dateTime: input.startAt.toISOString(), timeZone: input.timezone },
    end: { dateTime: input.endAt.toISOString(), timeZone: input.timezone },
    attendees: [{ email: input.patientEmail }, { email: input.clinicianEmail }],
    ...(input.type === "online" ? { conferenceData: { createRequest: { requestId: `curalink-${eventId.slice(0, 40)}` } } } : {}),
  };
  let event: GoogleEvent;
  try {
    event = await calendarRequest<GoogleEvent>(input.userId, `/${eventId}?conferenceDataVersion=1`, { method: "GET" });
  } catch {
    try {
      event = await calendarRequest<GoogleEvent>(input.userId, `?conferenceDataVersion=1`, { method: "POST", body: JSON.stringify(resource) });
    } catch (error) {
      // A retry after an interrupted insert can return an event conflict; fetch the deterministic event id.
      try { event = await calendarRequest<GoogleEvent>(input.userId, `/${eventId}?conferenceDataVersion=1`, { method: "GET" }); }
      catch { throw error; }
    }
  }
  if (input.type === "online") {
    for (let attempt = 0; attempt < 6 && !meetUrl(event); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      event = await calendarRequest<GoogleEvent>(input.userId, `/${eventId}?conferenceDataVersion=1`, { method: "GET" });
    }
    if (!meetUrl(event)) {
      await calendarRequest(input.userId, `/${eventId}`, { method: "DELETE" }).catch(() => undefined);
      throw new AppError("DEPENDENCY_UNAVAILABLE", "Google Meet link generation did not complete. The appointment remains pending.", 502);
    }
  }
  return { eventId, meetUrl: input.type === "online" ? meetUrl(event) : undefined };
}

export async function updateCalendarEvent(userId: string, eventId: string, startAt: Date, endAt: Date, timezone: string) {
  await calendarRequest(userId, `/${eventId}?conferenceDataVersion=1`, {
    method: "PATCH", body: JSON.stringify({ start: { dateTime: startAt.toISOString(), timeZone: timezone }, end: { dateTime: endAt.toISOString(), timeZone: timezone } }),
  });
}
export async function deleteCalendarEvent(userId: string, eventId: string) {
  await calendarRequest(userId, `/${eventId}`, { method: "DELETE" });
}
export async function revokeCalendarConnection(userId: string) {
  const connection = await CalendarConnection.findOne({ userId }).select("+encryptedRefreshToken");
  if (connection) {
    const token = decryptRefreshToken(connection.encryptedRefreshToken);
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => undefined);
    await CalendarConnection.deleteOne({ _id: connection._id });
  }
}

