import { z } from "zod";

const databaseEnvSchema = z.object({
  MONGODB_URI: z
    .string()
    .trim()
    .min(1)
    .refine(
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

const aiEnvSchema = z.object({
  GROQ_API_KEY: z
    .string()
    .trim()
    .min(1)
    .refine(
      (value) => !value.toLowerCase().includes("replace-with"),
      "GROQ_API_KEY must contain a configured API key.",
    ),
  GROQ_MODEL: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-zA-Z0-9._/-]+$/, "GROQ_MODEL contains invalid characters.")
    .default("openai/gpt-oss-120b"),
  GROQ_MAX_TOKENS_LAKSHAN: z.coerce.number().int().min(256).max(4096).default(2400),
  GROQ_MAX_TOKENS_SHODH: z.coerce.number().int().min(256).max(4096).default(1400),
  GROQ_MAX_TOKENS_SURAKSHA: z.coerce.number().int().min(256).max(4096).default(1600),
  GROQ_MAX_TOKENS_NIDAN: z.coerce.number().int().min(512).max(4096).default(2200),
});

const geminiEnvSchema = z.object({
  GEMINI_API_KEY: z.string().trim().min(1),
  GEMINI_MODEL: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/, "GEMINI_MODEL contains invalid characters.")
    .default("gemini-3.8-flash"),
});

const openRouterEnvSchema = z.object({
  OPENROUTER_API_KEY: z.string().trim().min(1),
  OPENROUTER_MODEL: z
    .string()
    .trim()
    .min(1)
    .max(150)
    .regex(/^[a-zA-Z0-9._:/-]+$/, "OPENROUTER_MODEL contains invalid characters.")
    .default("nvidia/nemotron-3.5-super-vl:free"),
});

const ragEnvSchema = z.object({
  RAG_SERVICE_URL: z.string().url().default("http://127.0.0.1:8000"),
  RAG_SERVICE_TOKEN: z.string().trim().min(32),
});

const vapiEnvSchema = z.object({
  NEXT_PUBLIC_VAPI_PUBLIC_KEY: z.string().trim().min(1),
  NEXT_PUBLIC_VAPI_ASSISTANT_ID: z.string().trim().min(1),
  VAPI_TOOL_WEBHOOK_SECRET: z.string().trim().min(32),
  // Keep voice traffic disabled until CuraLink's Vapi privacy and data-processing settings are reviewed.
  VAPI_DATA_PROCESSING_APPROVED: z.enum(["true", "false"]).default("false"),
});

export type ServerEnvironment = z.infer<typeof databaseEnvSchema>;
export type AuthEnvironment = z.infer<typeof authEnvSchema>;
export type AIEnvironment = z.infer<typeof aiEnvSchema>;
export type GeminiEnvironment = z.infer<typeof geminiEnvSchema>;
export type OpenRouterEnvironment = z.infer<typeof openRouterEnvSchema>;
export type RagEnvironment = z.infer<typeof ragEnvSchema>;
export type VapiEnvironment = z.infer<typeof vapiEnvSchema>;

let validatedEnvironment: ServerEnvironment | null = null;
let validatedAuthEnvironment: AuthEnvironment | null = null;
let validatedAIEnvironment: AIEnvironment | null = null;
let validatedGeminiEnvironment: GeminiEnvironment | null = null;
let validatedOpenRouterEnvironment: OpenRouterEnvironment | null = null;
let validatedRagEnvironment: RagEnvironment | null = null;
let validatedVapiEnvironment: VapiEnvironment | null = null;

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

export function getAIEnvironment(): AIEnvironment {
  if (validatedAIEnvironment) {
    return validatedAIEnvironment;
  }

  const result = aiEnvSchema.safeParse(process.env);
  if (!result.success) {
    throw new Error("AI provider environment configuration is invalid.");
  }
  validatedAIEnvironment = result.data;
  return validatedAIEnvironment;
}

export function getGeminiEnvironment(): GeminiEnvironment {
  if (validatedGeminiEnvironment) {
    return validatedGeminiEnvironment;
  }

  const result = geminiEnvSchema.safeParse(process.env);
  if (!result.success) {
    throw new Error("Gemini environment configuration is invalid.");
  }

  validatedGeminiEnvironment = result.data;
  return validatedGeminiEnvironment;
}

export function getOpenRouterEnvironment(): OpenRouterEnvironment {
  if (validatedOpenRouterEnvironment) return validatedOpenRouterEnvironment;
  const result = openRouterEnvSchema.safeParse(process.env);
  if (!result.success) throw new Error("OpenRouter environment configuration is invalid.");
  validatedOpenRouterEnvironment = result.data;
  return validatedOpenRouterEnvironment;
}

export function getRagEnvironment(): RagEnvironment {
  if (validatedRagEnvironment) return validatedRagEnvironment;
  const result = ragEnvSchema.safeParse(process.env);
  if (!result.success) throw new Error("Research Assistant service configuration is invalid.");
  validatedRagEnvironment = result.data;
  return validatedRagEnvironment;
}

export function getVapiEnvironment(): VapiEnvironment {
  if (validatedVapiEnvironment) return validatedVapiEnvironment;
  const result = vapiEnvSchema.safeParse(process.env);
  if (!result.success) throw new Error("Vapi environment configuration is invalid.");
  validatedVapiEnvironment = result.data;
  return validatedVapiEnvironment;
}
