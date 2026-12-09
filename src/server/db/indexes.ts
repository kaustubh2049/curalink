import connectDB from "./mongodb";

import User from "../models/User";
import PatientProfile from "../models/PatientProfile";
import ClinicianProfile from "../models/ClinicianProfile";
import Assessment from "../models/Assessment";
import Appointment from "../models/Appointment";
import AppointmentSlot from "../models/AppointmentSlot";
import AssessmentShare from "../models/AssessmentShare";
import AssessmentReview from "../models/AssessmentReview";
import Notification from "../models/Notification";
import CalendarConnection from "../models/CalendarConnection";
import PatientDataShare from "../models/PatientDataShare";
import SupportRequest from "../models/SupportRequest";
import PatientRecord from "../models/PatientRecord";
import ResearchDocument from "../models/ResearchDocument";
import ResearchConversation from "../models/ResearchConversation";
import MedicineAnalysisHistory from "../models/MedicineAnalysisHistory";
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
    Appointment.createIndexes(),
    AppointmentSlot.createIndexes(),
    AssessmentShare.createIndexes(),
    AssessmentReview.createIndexes(),
    Notification.createIndexes(),
    CalendarConnection.createIndexes(),
    PatientDataShare.createIndexes(),
    SupportRequest.createIndexes(),
    PatientRecord.createIndexes(),
    ResearchDocument.createIndexes(),
    ResearchConversation.createIndexes(),
    MedicineAnalysisHistory.createIndexes(),
  ]);

  console.log("Development database indexes created successfully.");
}
