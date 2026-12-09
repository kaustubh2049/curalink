import mongoose from "mongoose";
import Appointment from "@/server/models/Appointment";
import Notification from "@/server/models/Notification";
import User from "@/server/models/User";

const ONE_HOUR_MS = 60 * 60 * 1000;

/** Idempotently materialize reminders for upcoming accepted appointments. */
export async function createDueAppointmentReminders(now = new Date()): Promise<number> {
  const dueAppointments = await Appointment.find({
    status: "accepted",
    startAt: { $gt: now, $lte: new Date(now.getTime() + ONE_HOUR_MS) },
  }).select("_id patientId clinicianId startAt endAt timezone type").lean();
  if (!dueAppointments.length) return 0;

  const clinicianIds = [...new Set(dueAppointments.map((item) => item.clinicianId.toString()))]
    .map((id) => new mongoose.Types.ObjectId(id));
  const clinicians = await User.find({ _id: { $in: clinicianIds } }).select("name").lean();
  const names = new Map(clinicians.map((clinician) => [clinician._id.toString(), clinician.name]));
  let created = 0;

  for (const appointment of dueAppointments) {
    // The exact scheduled start is part of the key: reschedules get a fresh reminder.
    const dedupeKey = `appointment-reminder:${appointment._id}:${appointment.startAt.getTime()}`;
    const clinicianName = names.get(appointment.clinicianId.toString()) || "your clinician";
    const localTime = new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium", timeStyle: "short", timeZone: appointment.timezone,
    }).format(appointment.startAt);
    const remainingMinutes = Math.ceil((appointment.startAt.getTime() - now.getTime()) / 60_000);
    const reminderText = remainingMinutes >= 60
      ? "is scheduled in one hour"
      : remainingMinutes <= 1
        ? "is starting shortly"
        : `is scheduled in about ${remainingMinutes} minutes`;
    try {
      const result = await Notification.updateOne({ dedupeKey }, {
        $setOnInsert: {
          recipientId: appointment.patientId,
          appointmentId: appointment._id,
          dedupeKey,
          kind: "appointment_reminder",
          title: "Appointment reminder",
          detail: `Your appointment with Dr. ${clinicianName} ${reminderText} on ${localTime} (${appointment.timezone}).`,
          href: `/patient/appointments#appointment-${appointment._id}`,
        },
      }, { upsert: true });
      if (result.upsertedCount > 0) {
        created += 1;
        const stillScheduled = await Appointment.exists({ _id: appointment._id, status: "accepted", startAt: { $eq: appointment.startAt, $gt: now } });
        if (!stillScheduled) await Notification.deleteOne({ dedupeKey });
      }
    } catch (error) {
      // A unique-key race means another worker already generated the reminder.
      if (!(typeof error === "object" && error !== null && "code" in error && error.code === 11000)) throw error;
    }
  }
  return created;
}

export async function removeAppointmentReminders(appointmentId: mongoose.Types.ObjectId) {
  await Notification.deleteMany({ appointmentId, kind: "appointment_reminder" });
}
