import { z } from "zod";

import { jsonBlock, UNTRUSTED_DATA_RULES } from "@/server/assessments/agents/prompts";
import {
  bhashaOutputSchema,
  lakshanOutputSchema,
  medicalContextSchema,
  symptomPayloadSchema,
  type BhashaOutput,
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
  bhasha: BhashaOutput;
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
Extract only patient-reported symptoms, locations, associated symptoms, and clearly stated negative symptoms. Keep the source evidence close to the patient's input. Do not infer absent symptoms. Use the explicitly submitted duration, severity, and onset exactly as given. List missing information as missing. Include relevant history, medications, and allergies only when present in the supplied medical context. Do not make a diagnosis. Return only the requested structured object.

${jsonBlock("Original symptom payload", input.symptoms)}
${jsonBlock("Bhasha interpretation; translation is uncertain when marked", input.bhasha)}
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
      bhasha: bhashaOutputSchema,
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
    ...checkedInput.bhasha.interpretations.flatMap((item) => [
      item.originalPhrase,
      item.normalizedMeaning,
    ]),
    checkedInput.bhasha.normalizedSymptomDescription,
  ].filter(Boolean);
  const contextValues = (values: string[], available: string[]) =>
    values.filter((value) =>
      available.some((candidate) => normalizedText(candidate) === normalizedText(value)),
    );
  const output = lakshanOutputSchema.parse({
    ...result.output,
    structuredSymptoms: result.output.structuredSymptoms
      .filter((item) => appearsInSources(item.evidence, symptomSources))
      .filter((item) => appearsInSources(item.symptom, symptomSources))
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
    },
  };
}
