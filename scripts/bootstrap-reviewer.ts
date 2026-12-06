import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { loadEnvConfig } from "@next/env";
import connectDB from "../src/server/db/mongodb";
import User from "../src/server/models/User";
import BootstrapState from "../src/server/models/BootstrapState";

loadEnvConfig(process.cwd());

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Usage: npm run bootstrap:reviewer -- reviewer@example.com");
  }

  await connectDB();
  if (await BootstrapState.exists({ _id: "credential_verifier_v1" })) {
    throw new Error("The one-time reviewer bootstrap has already been used.");
  }
  if (await User.exists({ role: "credential_verifier" })) {
    throw new Error("A credential verifier already exists; bootstrap is not available.");
  }
  const user = await User.findOne({ email, status: "active", role: "unassigned" });
  if (!user) {
    throw new Error("No active unassigned account matches that email. Ask the reviewer to sign in once first.");
  }

  const rl = createInterface({ input: stdin, output: stdout });
  const confirmation = await rl.question(`Promote ${email} to CuraLink credential reviewer? Type APPROVE:${email}: `);
  rl.close();
  if (confirmation !== `APPROVE:${email}`) throw new Error("Confirmation did not match; no changes made.");

  const lock = await BootstrapState.create({
    _id: "credential_verifier_v1",
    completedAt: new Date(),
    reviewerId: user._id.toString(),
  }).catch(() => null);
  if (!lock) throw new Error("The one-time bootstrap was already claimed by another process.");

  const updated = await User.updateOne(
    { _id: user._id, role: "unassigned", status: "active" },
    { $set: { role: "credential_verifier", onboardingStatus: "complete" } },
  );
  if (updated.modifiedCount !== 1) {
    await BootstrapState.deleteOne({ _id: "credential_verifier_v1" });
    throw new Error("Account changed while bootstrap was running; retry after review.");
  }
  console.log(`Credential reviewer provisioned for ${email}. Run this bootstrap only once.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Reviewer bootstrap failed.");
  process.exitCode = 1;
});
