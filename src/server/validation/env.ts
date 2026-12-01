import { z } from "zod";

const databaseEnvSchema = z.object({
  MONGODB_URI: z.string().trim().min(1).refine(
    (value) => !/[<>]/.test(value),
    "MONGODB_URI must not contain placeholder values.",
  ),
});

const authEnvSchema = z.object({
  NEXTAUTH_SECRET: z.string().trim().min(32),
  NEXTAUTH_URL: z.string().url(),
  GOOGLE_CLIENT_ID: z.string().trim().min(1),
  GOOGLE_CLIENT_SECRET: z.string().trim().min(1),
});

export type ServerEnvironment = z.infer<typeof databaseEnvSchema>;
export type AuthEnvironment = z.infer<typeof authEnvSchema>;

let validatedEnvironment: ServerEnvironment | null = null;
let validatedAuthEnvironment: AuthEnvironment | null = null;

export function getServerEnvironment(): ServerEnvironment {
  if (validatedEnvironment) {
    return validatedEnvironment;
  }

  const result = databaseEnvSchema.safeParse(process.env);
  if (!result.success) {
    throw new Error("Server environment configuration is invalid.");
  }

  validatedEnvironment = result.data;
  return validatedEnvironment;
}

export function getAuthEnvironment(): AuthEnvironment {
  if (validatedAuthEnvironment) {
    return validatedAuthEnvironment;
  }
  const result = authEnvSchema.safeParse(process.env);
  if (!result.success) {
    throw new Error("Authentication environment configuration is invalid.");
  }
  validatedAuthEnvironment = result.data;
  return validatedAuthEnvironment;
}
