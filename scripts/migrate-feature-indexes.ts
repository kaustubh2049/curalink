import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";
import connectDB from "../src/server/db/mongodb";
import Notification from "../src/server/models/Notification";
import ResearchDocument from "../src/server/models/ResearchDocument";
import ResearchConversation from "../src/server/models/ResearchConversation";
import MedicineAnalysisHistory from "../src/server/models/MedicineAnalysisHistory";

loadEnvConfig(process.cwd());

async function main() {
  try {
    await connectDB();
    await Promise.all([
      Notification.createIndexes(),
      ResearchDocument.createIndexes(),
      ResearchConversation.createIndexes(),
      MedicineAnalysisHistory.createIndexes(),
    ]);
    console.log("Appointment reminder and feature indexes created.");
  } catch {
    console.error("Feature index setup failed. Check database availability and index conflicts.");
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState) await mongoose.disconnect();
  }
}

void main();
