import connectDB from "./mongodb";

import User from "../models/User";
import PatientProfile from "../models/PatientProfile";
import ClinicianProfile from "../models/ClinicianProfile";
import Assessment from "../models/Assessment";
/**
 * Creates indexes declared in our Mongoose schemas.
 *
 * This function is intended only for explicit development use.
 * Production indexes will be managed through reviewed migrations.
 */
export async function createDevelopmentIndexes(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Development index creation is disabled in production.");
  }

  await connectDB();

  await Promise.all([
    Assessment.createIndexes(),
    User.createIndexes(),
    PatientProfile.createIndexes(),
    ClinicianProfile.createIndexes(),
  ]);

  console.log("Development database indexes created successfully.");
}
