import { NextResponse } from "next/server";
import connectDB from "@/server/db/mongodb";
import mongoose from "mongoose";

export async function GET() {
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
    });
  } catch (error) {
    console.error("Database connection failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Database connection failed",
      },
      { status: 503 },
    );
  }
}
