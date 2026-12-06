import { describe, expect, it } from "vitest";

import { invokeFoundationGraph } from "@/server/assessments/graph/foundation";

describe("assessment LangGraph foundation", () => {
  it("runs a typed state through a compiled graph node", async () => {
    await expect(invokeFoundationGraph("synthetic input")).resolves.toEqual({
      input: "synthetic input",
      output: "Processed: synthetic input",
    });
  });
});
