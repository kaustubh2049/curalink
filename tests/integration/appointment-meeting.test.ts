import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), connectDB: vi.fn() }));
vi.mock("@/server/auth/guards", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/server/db/mongodb", () => ({ default: mocks.connectDB }));

import { GET as joinMeeting } from "@/app/api/v1/appointments/[appointmentId]/meeting/route";
import Appointment from "@/server/models/Appointment";

let mongo: MongoMemoryServer;
const patientId = new mongoose.Types.ObjectId();
const clinicianId = new mongoose.Types.ObjectId();

beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); });
beforeEach(async () => { await Appointment.deleteMany({}); mocks.connectDB.mockResolvedValue(undefined); mocks.requireRole.mockReset(); });
afterEach(() => mocks.requireRole.mockReset());
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

async function appointment(startAt: Date, endAt: Date, status: "accepted" | "cancelled" = "accepted", type: "online" | "offline" = "online") {
  return Appointment.create({ patientId, clinicianId, type, startAt, endAt, timezone: "Asia/Kolkata", reason: "Synthetic test", status, meetUrl: "https://meet.google.com/abc-defg-hij" });
}
async function requestJoin(id: string) {
  return joinMeeting(new Request("http://localhost/api/v1/appointments/meeting"), { params: Promise.resolve({ appointmentId: id }) });
}

describe("server-side appointment meeting eligibility", () => {
  it("redirects a participant only during an accepted online appointment window", async () => {
    const now = new Date();
    const item = await appointment(new Date(now.getTime() - 5_000), new Date(now.getTime() + 60_000));
    mocks.requireRole.mockResolvedValue({ role: "patient", _id: patientId });
    const response = await requestJoin(item._id.toString());
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(item.meetUrl);
  });

  it("rejects meetings that have not started or have ended", async () => {
    const future = await appointment(new Date(Date.now() + 60_000), new Date(Date.now() + 120_000));
    mocks.requireRole.mockResolvedValue({ role: "patient", _id: patientId });
    expect((await requestJoin(future._id.toString())).status).toBe(409);
    const expired = await appointment(new Date(Date.now() - 120_000), new Date(Date.now() - 60_000));
    expect((await requestJoin(expired._id.toString())).status).toBe(409);
  });

  it("rejects cancelled, offline, and nonparticipant access", async () => {
    const cancelled = await appointment(new Date(Date.now() - 5_000), new Date(Date.now() + 60_000), "cancelled");
    mocks.requireRole.mockResolvedValue({ role: "patient", _id: patientId });
    expect((await requestJoin(cancelled._id.toString())).status).toBe(409);
    const offline = await appointment(new Date(Date.now() - 5_000), new Date(Date.now() + 60_000), "accepted", "offline");
    expect((await requestJoin(offline._id.toString())).status).toBe(409);
    mocks.requireRole.mockResolvedValue({ role: "patient", _id: new mongoose.Types.ObjectId() });
    expect((await requestJoin(offline._id.toString())).status).toBe(403);
  });
});
