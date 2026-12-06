import { z } from "zod";
import { AppError } from "@/server/errors";

const supabaseServiceSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
});
const calendarSchema = z.object({
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  NEXTAUTH_URL: z.string().url(),
  NEXTAUTH_SECRET: z.string().min(32),
  CALENDAR_TOKEN_ENCRYPTION_KEY: z.string().min(1),
});
export type SupabaseEnvironment = z.infer<typeof supabaseServiceSchema>;
export type PortalEnvironment = z.infer<typeof calendarSchema>;

export function getSupabaseEnvironment(): SupabaseEnvironment {
  const parsed = supabaseServiceSchema.safeParse(process.env);
  if (!parsed.success) throw new AppError("DEPENDENCY_UNAVAILABLE", "Supabase message storage is not configured on this CuraLink server.", 503);
  return parsed.data;
}

export function getPortalEnvironment(): PortalEnvironment {
  const parsed = calendarSchema.safeParse(process.env);
  if (!parsed.success) throw new AppError("DEPENDENCY_UNAVAILABLE", "Google Calendar is not configured on this CuraLink server. Set its OAuth client, encryption key, and public application URL, then restart the server.", 503);
  return parsed.data;
}
