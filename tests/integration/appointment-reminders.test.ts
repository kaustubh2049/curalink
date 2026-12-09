import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

import Appointment from "@/server/models/Appointment";
import Notification from "@/server/models/Notification";
import User from "@/server/models/User";
import { createDueAppointmentReminders, removeAppointmentReminders } from "@/server/notifications/appointment-reminders";

let mongo: MongoMemoryServer;
let patientId: mongoose.Types.ObjectId;
let clinicianId: mongoose.Types.ObjectId;

async function makeUser(name: string, role: "patient" | "clinician") {
  return User.create({ googleSubject: `reminder-${role}-${name}`, email: `${role}-${name}@example.test`, name, role, onboardingStatus: "complete", status: "active" });
}
async function makeAppointment(startAt: Date, status: "accepted" | "cancelled" = "accepted") {
  return Appointment.create({ patientId, clinicianId, type: "online", startAt, endAt: new Date(startAt.getTime() + 30 * 60_000), timezone: "Asia/Kolkata", reason: "Synthetic test appointment", status });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Appointment.createIndexes(), Notification.createIndexes(), User.createIndexes()]);
});
beforeEach(async () => {
  await Promise.all([Appointment.deleteMany({}), Notification.deleteMany({}), User.deleteMany({})]);
  patientId = (await makeUser("Patient", "patient"))._id;
  clinicianId = (await makeUser("Clinician", "clinician"))._id;
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("in-app appointment reminder worker", () => {
  it("creates one reminder near one hour and does not duplicate it", async () => {
    const now = new Date("2030-12-01T10:00:00Z");
    const appointment = await makeAppointment(new Date(now.getTime() + 60 * 60_000));
    expect(await createDueAppointmentReminders(now)).toBe(1);
    expect(await createDueAppointmentReminders(now)).toBe(0);
    const reminder = await Notification.findOne({ appointmentId: appointment._id }).lean();
    expect(reminder).toMatchObject({ recipientId: patientId, kind: "appointment_reminder", dedupeKey: `appointment-reminder:${appointment._id}:${appointment.startAt.getTime()}` });
    expect(reminder?.detail).toContain("Dr. Clinician");
    expect(reminder?.detail).toContain("in one hour");
    expect(reminder?.href).toContain(`/patient/appointments#appointment-${appointment._id}`);
  });

  it("skips cancelled and already-started appointments", async () => {
    const now = new Date("2030-12-01T10:00:00Z");
    await makeAppointment(new Date(now.getTime() + 20 * 60_000), "cancelled");
    await makeAppointment(new Date(now.getTime() - 60_000));
    expect(await createDueAppointmentReminders(now)).toBe(0);
    expect(await Notification.countDocuments({ kind: "appointment_reminder" })).toBe(0);
  });

  it("notifies sensibly when a new appointment is less than an hour away", async () => {
    const now = new Date("2030-12-01T10:00:00Z");
    const appointment = await makeAppointment(new Date(now.getTime() + 12 * 60_000));
    expect(await createDueAppointmentReminders(now)).toBe(1);
    expect((await Notification.findOne({ appointmentId: appointment._id }).lean())?.detail).toContain("scheduled in about 12 minutes");
  });

  it("removes the reminder for a proposed time and creates a new one only after rescheduling", async () => {
    const now = new Date("2030-12-01T10:00:00Z");
    const originalStart = new Date(now.getTime() + 45 * 60_000);
    const appointment = await makeAppointment(originalStart);
    expect(await createDueAppointmentReminders(now)).toBe(1);
    await Appointment.updateOne({ _id: appointment._id }, { $set: { status: "reschedule_requested" } });
    await removeAppointmentReminders(appointment._id);
    expect(await Notification.countDocuments({ appointmentId: appointment._id })).toBe(0);
    expect(await createDueAppointmentReminders(now)).toBe(0);
    const newStart = new Date(now.getTime() + 55 * 60_000);
    await Appointment.updateOne({ _id: appointment._id }, { $set: { status: "accepted", startAt: newStart, endAt: new Date(newStart.getTime() + 30 * 60_000) } });
    expect(await createDueAppointmentReminders(now)).toBe(1);
    const reminders = await Notification.find({ appointmentId: appointment._id }).lean();
    expect(reminders).toHaveLength(1);
    expect(reminders[0].dedupeKey).toContain(String(newStart.getTime()));
  });
});
