import mongoose from "mongoose";

async function main() {
  const uri = process.env.MONGODB_TEST_URI?.trim();
  if (!uri) {
    console.log(
      "BLOCKED: MONGODB_TEST_URI is not configured. Configure an isolated replica-set test database before verifying transactions.",
    );
    return;
  }

  await mongoose.connect(uri, { bufferCommands: false });
  const hello = await mongoose.connection.db?.admin().command({ hello: 1 });
  const topology =
    hello && typeof hello === "object"
      ? (hello as { setName?: string }).setName
      : undefined;
  if (!topology) {
    console.log(
      "BLOCKED: The isolated MongoDB deployment is not a replica set.",
    );
    await mongoose.disconnect();
    return;
  }

  const session = await mongoose.startSession();
  await session.withTransaction(async () => {
    const database = mongoose.connection.db;
    if (!database) throw new Error("Database is unavailable.");
    await database.collection("__phase1_transaction_check").insertOne(
      { synthetic: true, checkedAt: new Date() },
      { session },
    );
  });
  await session.endSession();
  await mongoose.disconnect();
  console.log("PASS: MongoDB replica-set transactions are available.");
}

void main().catch(async (error: unknown) => {
  await mongoose.disconnect().catch(() => undefined);
  const message =
    error instanceof Error ? error.message : "Unknown transaction check failure.";
  console.log(`BLOCKED: Transaction check failed: ${message}`);
  process.exitCode = 1;
});
