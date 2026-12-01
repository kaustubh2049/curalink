import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import mongoose from "mongoose";
import { AppError, errorResponse } from "@/server/errors";
import { createLogger } from "@/server/logging";

export async function GET() {
  const correlationId = crypto.randomUUID();
  try {
    await connectDB();

    const database = mongoose.connection.db;
    if (!database) {
      throw new Error("MongoDB connection is not ready");
    }

    await database.admin().ping();

    return NextResponse.json({
      success: true,
      message: "MongoDB connected successfully",
      database: database.databaseName,
      correlationId,
    });
  } catch {
    createLogger({ correlationId }).error("Database readiness check failed.");
    return errorResponse(
      new AppError(
        "DEPENDENCY_UNAVAILABLE",
        "The database is temporarily unavailable.",
        503,
      ),
      correlationId,
    );
  }
}
