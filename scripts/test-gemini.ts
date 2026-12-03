import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

import { generateAssessmentReport } from "../src/server/ai/gemini";
import type { IAssessment } from "../src/server/models/Assessment";

async function main() {
  const testAssessment = {
    symptoms: {
      primary: "मला गेल्या दोन दिवसांपासून डोकेदुखी होत आहे.",
      additional: [
        "चक्कर येणे",
        "मळमळ होणे",
        "थकवा जाणवणे",
        "प्रकाशाकडे पाहिल्यावर डोळ्यांना त्रास होणे",
      ],
      duration: "२ दिवस",
      severity: 6,
      onset: "gradual",
      bodyLocation: "कपाळ आणि डोक्याच्या दोन्ही बाजूंना",
      notes:
        "सकाळी उठल्यानंतर डोकेदुखी कमी असते, " +
        "परंतु दिवसभर काम केल्यानंतर ती वाढते. " +
        "पुरेशी झोप घेतल्यानंतर थोडा आराम मिळतो. " +
        "गेल्या काही दिवसांपासून झोप व्यवस्थित झालेली नाही.",
    },
    inputLanguage: "mr",
    preferredLanguage: "mr",
  } as IAssessment;

  console.log("Starting Gemini test...");
  console.log("Input language: Marathi");
  console.log("Expected output language: Marathi\n");

  try {
    const startTime = Date.now();

    const report = await generateAssessmentReport(testAssessment);

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    console.log("GEMINI RESPONSE");
    console.log("==============================");

    console.log(JSON.stringify(report, null, 2));

    console.log("\nTEST RESULTS");
    console.log("==============================");
    console.log("API call: SUCCESS");
    console.log("Summary:", Boolean(report.summary));
    console.log("Possible explanations:", report.possibleExplanations.length);
    console.log("Urgency:", report.urgency);
    console.log("Warning signs:", report.warningSigns.length);
    console.log("Recommendations:", report.recommendations.length);
    console.log("Duration:", `${duration} seconds`);
  } catch (error) {
    console.error("\nGEMINI TEST FAILED");

    if (error instanceof Error) {
      console.error(error.message);
    } else {
      console.error(error);
    }

    process.exitCode = 1;
  }
}

main();
