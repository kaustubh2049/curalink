import { afterEach, describe, expect, it, vi } from "vitest";

const select = vi.fn();
vi.mock("@/server/models/CalendarConnection", () => ({
  default: { findOne: vi.fn(() => ({ select })) },
}));

describe("Google Calendar provider adapter", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("creates an online event and returns its generated Meet URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test");
    vi.stubEnv("GOOGLE_CLIENT_ID", "client-id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "client-secret");
    vi.stubEnv("NEXTAUTH_URL", "https://curalink.example");
    vi.stubEnv("NEXTAUTH_SECRET", "test-secret-long-enough-for-nextauth-portal");
    vi.stubEnv("CALENDAR_TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 4).toString("base64"));

    const { encryptRefreshToken, createCalendarEvent } = await import("@/server/portal/google-calendar");
    select.mockResolvedValue({ encryptedRefreshToken: encryptRefreshToken("synthetic-refresh-token") });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "synthetic-access-token" }), { status: 200 }))
      .mockResolvedValueOnce(new Response("not found", { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "synthetic-access-token" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "event-id", hangoutLink: "https://meet.google.com/synthetic-room" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await createCalendarEvent({
      userId: "507f1f77bcf86cd799439011",
      appointmentId: "507f1f77bcf86cd799439012",
      type: "online",
      startAt: new Date("2030-12-02T04:00:00.000Z"),
      endAt: new Date("2030-12-02T04:30:00.000Z"),
      timezone: "Asia/Kolkata",
      patientEmail: "patient@example.test",
      clinicianEmail: "doctor@example.test",
    });

    expect(result).toEqual({ eventId: expect.any(String), meetUrl: "https://meet.google.com/synthetic-room" });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(String(fetchMock.mock.calls[1][0])).toContain("/events/");
    expect(String(fetchMock.mock.calls[3][0])).toContain("/events?conferenceDataVersion=1");
    const eventBody = JSON.parse(String((fetchMock.mock.calls[3][1] as RequestInit).body)) as { conferenceData?: unknown };
    expect(eventBody.conferenceData).toBeDefined();
  });
});
