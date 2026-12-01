import mongoose from "mongoose";
import { createDevelopmentIndexes } from "../src/server/db/indexes";

async function main() {
  try {
    await createDevelopmentIndexes();
    console.log("Index setup completed.");
  } catch (error) {
    console.error("Index setup failed:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

void main();
