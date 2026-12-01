import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import User from "@/server/models/User";

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await User.createIndexes();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("User MongoDB constraints", () => {
  it("creates and enforces unique Google subjects", async () => {
    await User.deleteMany({});
    await User.create({
      googleSubject: "google-test-subject",
      email: "test@example.com",
      name: "Test User",
      role: "unassigned",
      onboardingStatus: "incomplete",
      status: "active",
    });

    await expect(
      User.create({
        googleSubject: "google-test-subject",
        email: "other@example.com",
        name: "Duplicate User",
        role: "unassigned",
        onboardingStatus: "incomplete",
        status: "active",
      }),
    ).rejects.toBeDefined();
  });

  it("rejects invalid role values", async () => {
    await expect(
      User.create({
        googleSubject: "invalid-role",
        email: "invalid@example.com",
        name: "Invalid Role",
        role: "admin" as never,
        onboardingStatus: "incomplete",
        status: "active",
      }),
    ).rejects.toBeDefined();
  });
});
