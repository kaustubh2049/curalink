import { describe, expect, it } from "vitest";

import { runBhashaAgent } from "@/server/assessments/agents/bhasha";
import { loadLocalIntegrationEnv } from "./load-local-integration-env";

const enabled = process.env.RUN_GROQ_INTEGRATION === "true";
if (enabled) loadLocalIntegrationEnv();

const hasGroqKey = Boolean(process.env.GROQ_API_KEY?.trim());
const integrationTest = enabled && hasGroqKey ? it : it.skip;

describe("real Groq structured-output integration", () => {
  integrationTest("invokes Groq with the actual Bhasha schema and synthetic symptoms", async () => {
    const result = await runBhashaAgent({
      symptoms: {
        primary: "Mild headache",
        additional: [],
        duration: "2 days",
        severity: 2,
        onset: "gradual",
      },
      inputLanguage: "English",
    });

    expect(result.run.provider).toBe("groq");
    expect(result.run.model).toBeTruthy();
    expect(result.output.declaredLanguage).toBe("English");
    expect(result.output.originalSymptomText).toContain("Mild headache");
  }, 45_000);
});
