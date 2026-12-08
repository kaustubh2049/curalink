import { z } from "zod";

import {
  jsonBlock,
  UNTRUSTED_DATA_RULES,
} from "@/server/assessments/agents/prompts";
import {
  assessmentLanguageSchema,
  lakshanOutputSchema,
  medicalContextSchema,
  symptomPayloadSchema,
  type AssessmentLanguage,
  type MedicalContext,
  type SymptomPayload,
} from "@/server/assessments/agents/contracts";
import {
  createGeminiGenerationSchema,
  invokeStructuredWithFallback,
} from "@/server/assessments/llm/structured-output";
import type { StructuredOutputProviders } from "@/server/assessments/llm/structured-output";

export interface LakshanInput {
  symptoms: SymptomPayload;
  inputLanguage: AssessmentLanguage;
  preferredLanguage: AssessmentLanguage;
  medicalContext: MedicalContext;
}

function normalizedText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function appearsInSources(value: string, sources: string[]): boolean {
  const candidate = normalizedText(value);
  if (candidate.length < 2) return false;
  return sources.some((source) => {
    const normalizedSource = normalizedText(source);
    return normalizedSource.includes(candidate) || candidate.includes(normalizedSource);
  });
}

export function createLakshanOutputSchema(symptoms: SymptomPayload) {
  return lakshanOutputSchema.extend({
    reportedDuration: z.literal(symptoms.duration),
    reportedSeverity: z.literal(symptoms.severity),
    onset: z.literal(symptoms.onset),
  });
}

export function createLakshanPrompt(input: LakshanInput): string {
  return `You are Lakshan, a symptom-structuring agent.
${UNTRUSTED_DATA_RULES}
Understand the original patient wording directly in ${input.inputLanguage}; it may contain informal spelling, transliteration, regional expressions, or code-switching between Indian languages and English. Do not translate the whole response into English and back. Write normalized symptom labels and patient-facing clinical text in ${input.preferredLanguage}. Keep evidence as a short verbatim phrase from the original input. Extract only patient-reported symptoms, locations, associated symptoms, and clearly stated negative symptoms. Do not infer absent symptoms or change uncertainty. Use explicitly submitted duration, severity, and onset exactly as given. List only clinically useful missing information in ${input.preferredLanguage}. Copy relevant medical history, medication, and allergy entries verbatim from the supplied context. Do not make a diagnosis.

Keep every field concise: use short phrases, avoid filler, and do not repeat the same fact across fields. Create one structuredSymptoms item per distinct patient-reported symptom; use empty arrays when there are no supported items. Keep reportedVersusInferred limited to clinically useful distinctions instead of repeating all symptom fields. Include only context entries relevant to the submitted symptoms. For PubMed retrieval only, provide concise English researchSearchTerms (no more than two per supported symptom); these terms are search metadata, not additional patient facts. Return only the requested structured object, with no markdown or surrounding text.

${jsonBlock("Original symptom payload", input.symptoms)}
${jsonBlock("Declared language of the original input", input.inputLanguage)}
${jsonBlock("Preferred language for normalized patient-facing text", input.preferredLanguage)}
${jsonBlock("Minimized patient medical context", input.medicalContext)}

`;
}

export async function runLakshanAgent(
  input: LakshanInput,
  providers?: StructuredOutputProviders,
) {
  const checkedInput = z
    .object({
      symptoms: symptomPayloadSchema,
      inputLanguage: assessmentLanguageSchema,
      preferredLanguage: assessmentLanguageSchema,
      medicalContext: medicalContextSchema,
    })
    .strict()
    .parse(input);
  const schema = createLakshanOutputSchema(checkedInput.symptoms);
  const prompt = createLakshanPrompt(checkedInput);
  const result = await invokeStructuredWithFallback(
    prompt,
    schema,
    providers,
    "LakshanOutput",
    "jsonSchema",
    createGeminiGenerationSchema(schema),
  );
  const symptomSources = [
    checkedInput.symptoms.primary,
    ...checkedInput.symptoms.additional,
    checkedInput.symptoms.bodyLocation ?? "",
    checkedInput.symptoms.notes ?? "",
  ].filter(Boolean);
  const contextValues = (values: string[], available: string[]) =>
    values.filter((value) =>
      available.some((candidate) => normalizedText(candidate) === normalizedText(value)),
    );
  const output = lakshanOutputSchema.parse({
    ...result.output,
    researchSearchTerms: result.output.researchSearchTerms.slice(0, 10),
    structuredSymptoms: result.output.structuredSymptoms
      .filter((item) => appearsInSources(item.evidence, symptomSources))
      .map((item) => ({
        ...item,
        bodyLocation:
          item.bodyLocation && appearsInSources(item.bodyLocation, symptomSources)
            ? item.bodyLocation
            : null,
        associatedSymptoms: item.associatedSymptoms.filter((value) =>
          appearsInSources(value, symptomSources),
        ),
        negativeSymptoms: item.negativeSymptoms.filter((value) =>
          appearsInSources(value, symptomSources),
        ),
      })),
    relevantMedicalHistory: contextValues(result.output.relevantMedicalHistory, [
      ...checkedInput.medicalContext.conditions,
      ...checkedInput.medicalContext.surgeries,
      ...checkedInput.medicalContext.familyHistory,
    ]),
    relevantMedications: contextValues(
      result.output.relevantMedications,
      checkedInput.medicalContext.medications,
    ),
    relevantAllergies: contextValues(
      result.output.relevantAllergies,
      checkedInput.medicalContext.allergies,
    ),
  });
  return {
    output,
    run: {
      stage: "lakshan" as const,
      provider: result.provider,
      model: result.model,
      status: "completed" as const,
      latencyMs: result.latencyMs,
      retryCount: result.retryCount,
      ...(result.tokenUsage ? { tokenUsage: result.tokenUsage } : {}),
    },
  };
}
