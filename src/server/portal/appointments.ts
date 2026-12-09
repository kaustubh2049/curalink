import { AppError } from "@/server/errors";
import AppointmentSlot from "@/server/models/AppointmentSlot";
import type { IClinicianProfile } from "@/server/models/ClinicianProfile";
import type { IAppointment } from "@/server/models/Appointment";
import type { Types } from "mongoose";

const SLOT_MS = 15 * 60 * 1000;
let indexesReady: Promise<unknown> | undefined;

function localDateParts(value: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const read = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const days: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { weekday: days[read("weekday")], minute: Number(read("hour")) * 60 + Number(read("minute")) };
}

function toUtcFromLocal(date: string, time: string, timezone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let utc = target;
  for (let i = 0; i < 4; i++) {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(utc));
    const read = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    utc += target - Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"));
  }
  return new Date(utc);
}

export function getScheduledStarts(profile: IClinicianProfile, date: string, now = new Date()) {
  const weekdays: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const candidates: { startAt: Date; endAt: Date; timezone: string; durationMinutes: number }[] = [];
  for (const schedule of profile.weeklyAvailability) {
    const scheduleDay = new Intl.DateTimeFormat("en-US", { timeZone: schedule.timezone, weekday: "short" }).format(toUtcFromLocal(date, "12:00", schedule.timezone));
    if (schedule.weekday !== weekdays[scheduleDay]) continue;
    const [startHour, startMinute] = schedule.startTime.split(":").map(Number);
    const [endHour, endMinute] = schedule.endTime.split(":").map(Number);
    const startBound = startHour * 60 + startMinute;
    const endBound = endHour * 60 + endMinute;
    for (let minute = startBound; minute + schedule.slotDurationMinutes <= endBound; minute += schedule.slotDurationMinutes) {
      const localTime = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
      const startAt = toUtcFromLocal(date, localTime, schedule.timezone);
      const endAt = new Date(startAt.getTime() + schedule.slotDurationMinutes * 60_000);
      if (startAt <= now || (schedule.effectiveFrom && startAt < schedule.effectiveFrom) || (schedule.effectiveUntil && startAt > schedule.effectiveUntil)) continue;
      candidates.push({ startAt, endAt, timezone: schedule.timezone, durationMinutes: schedule.slotDurationMinutes });
    }
  }
  return candidates.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}

export function assertAppointmentAvailability(
  profile: IClinicianProfile,
  input: { type: "online" | "offline"; startAt: Date; endAt: Date; timezone: string },
) {
  if (input.startAt <= new Date()) throw new AppError("VALIDATION_ERROR", "Appointment start time must be in the future.", 422);
  if (!profile.consultationTypes.includes(input.type)) throw new AppError("CONFLICT", "This clinician does not offer that consultation type.", 409);
  if (input.startAt.getTime() % SLOT_MS || input.endAt.getTime() % SLOT_MS || input.endAt <= input.startAt) {
    throw new AppError("VALIDATION_ERROR", "Appointment times must align to 15-minute boundaries.", 422);
  }
  const duration = (input.endAt.getTime() - input.startAt.getTime()) / 60000;
  const available = profile.weeklyAvailability.some((slot) => {
    if (slot.timezone !== input.timezone || slot.slotDurationMinutes !== duration) return false;
    if (slot.effectiveFrom && input.startAt < slot.effectiveFrom) return false;
    if (slot.effectiveUntil && input.startAt > slot.effectiveUntil) return false;
    const start = localDateParts(input.startAt, slot.timezone);
    const end = localDateParts(input.endAt, slot.timezone);
    if (start.weekday !== slot.weekday || end.weekday !== slot.weekday) return false;
    const [sh, sm] = slot.startTime.split(":").map(Number);
    const [eh, em] = slot.endTime.split(":").map(Number);
    return start.minute >= sh * 60 + sm && end.minute <= eh * 60 + em;
  });
  if (!available) throw new AppError("CONFLICT", "The selected time is outside the clinician's published availability.", 409);
}

function buckets(startAt: Date, endAt: Date): Date[] {
  const result: Date[] = [];
  for (let value = startAt.getTime(); value < endAt.getTime(); value += SLOT_MS) result.push(new Date(value));
  return result;
}

export async function reserveAppointmentTime(appointment: IAppointment & { _id: Types.ObjectId }, clinicianId: Types.ObjectId, startAt: Date, endAt: Date) {
  indexesReady ??= AppointmentSlot.createIndexes();
  await indexesReady;
  const target = buckets(startAt, endAt);
  const existing = await AppointmentSlot.find({ appointmentId: appointment._id }).select("startsAt").lean();
  const held = new Set(existing.map((slot) => slot.startsAt.getTime()));
  const added = target.filter((slot) => !held.has(slot.getTime()));
  if (added.length) {
    try {
      await AppointmentSlot.insertMany(added.map((startsAt) => ({ clinicianId, appointmentId: appointment._id, startsAt })));
    } catch (error) {
      await AppointmentSlot.deleteMany({ appointmentId: appointment._id, startsAt: { $in: added } });
      if (error instanceof Error && "code" in error && error.code === 11000) throw new AppError("CONFLICT", "This appointment time has just been booked.", 409);
      throw error;
    }
  }
  const keep = new Set(target.map((slot) => slot.getTime()));
  return {
    commit: async () => AppointmentSlot.deleteMany({ appointmentId: appointment._id, startsAt: { $nin: [...keep].map((ms) => new Date(ms)) } }),
    rollback: async () => {
    if (added.length) await AppointmentSlot.deleteMany({ appointmentId: appointment._id, startsAt: { $in: added } });
    },
  };
}

export async function releaseAppointmentTime(appointmentId: Types.ObjectId) {
  await AppointmentSlot.deleteMany({ appointmentId });
}

/** Only accepted online consultations can be joined during their UTC interval. */
export function isAppointmentJoinEligible(appointment: {
  status: string;
  type: string;
  startAt: Date | string;
  endAt: Date | string;
  meetUrl?: string | null;
}, now = new Date()): boolean {
  const startAt = new Date(appointment.startAt).getTime();
  const endAt = new Date(appointment.endAt).getTime();
  const current = now.getTime();
  return appointment.status === "accepted" && appointment.type === "online" && Boolean(appointment.meetUrl) &&
    Number.isFinite(startAt) && Number.isFinite(endAt) && current >= startAt && current < endAt;
}
