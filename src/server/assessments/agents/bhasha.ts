import { z } from "zod";

import { invokeStructuredWithFallback } from "@/server/assessments/llm/structured-output";
import { jsonBlock, UNTRUSTED_DATA_RULES } from "@/server/assessments/agents/prompts";
import {
  assessmentLanguageSchema,
  bhashaOutputSchema,
  symptomPayloadSchema,
  type AssessmentLanguage,
  type SymptomPayload,
} from "@/server/assessments/agents/contracts";

export interface BhashaInput {
  symptoms: SymptomPayload;
  inputLanguage: AssessmentLanguage;
}

export async function runBhashaAgent(input: BhashaInput) {
  const checkedInput = z
    .object({
      symptoms: symptomPayloadSchema,
      inputLanguage: assessmentLanguageSchema,
    })
    .strict()
    .parse(input);
  const originalSymptomText = JSON.stringify(checkedInput.symptoms);
  const prompt = `You are Bhasha, a cautious language-understanding agent for a patient symptom assessment.
${UNTRUSTED_DATA_RULES}
Understand the symptoms in the declared input language. Provide a concise normalized description in English for downstream analysis while preserving the patient's original text exactly. Keep the declared input language separate from any detected language. Mark ambiguous expressions and uncertainty; do not guess a medical meaning. Normalization is an interpretation, not a medically verified fact. Return only the requested structured object.

${jsonBlock("Declared input language", checkedInput.inputLanguage)}
${jsonBlock("Original symptom payload; preserve its exact serialized value", checkedInput.symptoms)}

`;
  const result = await invokeStructuredWithFallback(
    prompt,
    bhashaOutputSchema,
    undefined,
    "BhashaOutput",
  );
  const output = bhashaOutputSchema.parse({
    ...result.output,
    originalSymptomText,
    declaredLanguage: checkedInput.inputLanguage,
  });
  return {
    output,
    run: {
      stage: "bhasha" as const,
      provider: result.provider,
      model: result.model,
      status: "completed" as const,
    },
  };
}
