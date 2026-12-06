import Notification, { type NotificationKind } from "@/server/models/Notification";
import type { Types } from "mongoose";

export async function createNotification(input: {
  recipientId: Types.ObjectId;
  kind: NotificationKind;
  title: string;
  detail: string;
  href: string;
}) {
  return Notification.create(input);
}
