import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";

async function main() {
  // Load environment variables from the project root (.env.local).
  // This must happen before importing modules that use environment variables.
  loadEnvConfig(process.cwd());

  if (!process.env.MONGODB_URI) {
    throw new Error(
      "MONGODB_URI is not configured. Check your root .env.local file.",
    );
  }

  // Import application modules only after loading environment variables.
  const { default: connectDB } = await import("../src/server/db/mongodb");
  const { default: User } = await import("../src/server/models/User");
  const { getSupabaseAdmin, messagingStorageError } =
    await import("../src/server/portal/supabase");

  // Connect to MongoDB.
  await connectDB();
  await User.createIndexes();

  // Retrieve users who already have a linked Supabase Auth identity.
  const users = await User.find({
    supabaseAuthUserId: { $exists: true, $ne: null },
  })
    .select("_id supabaseAuthUserId")
    .lean();

  const identityByMongoId = new Map(
    users.map((user) => [user._id.toString(), user.supabaseAuthUserId!]),
  );

  const supabase = getSupabaseAdmin();

  let migratedConversations = 0;
  let migratedMessages = 0;
  let unresolved = 0;

  // Migrate conversation participant identities.
  for (let offset = 0; ; offset += 500) {
    const page = await supabase
      .from("conversations")
      .select("id,patient_id,clinician_id,patient_auth_id,clinician_auth_id")
      .order("id", { ascending: true })
      .range(offset, offset + 499);

    if (page.error) {
      throw messagingStorageError(page.error);
    }

    if (!page.data?.length) break;

    for (const conversation of page.data) {
      if (conversation.patient_auth_id && conversation.clinician_auth_id) {
        continue;
      }

      const patientAuthId = identityByMongoId.get(conversation.patient_id);

      const clinicianAuthId = identityByMongoId.get(conversation.clinician_id);

      if (!patientAuthId || !clinicianAuthId) {
        unresolved += 1;
        continue;
      }

      const result = await supabase
        .from("conversations")
        .update({
          patient_auth_id: patientAuthId,
          clinician_auth_id: clinicianAuthId,
        })
        .eq("id", conversation.id);

      if (result.error) {
        throw messagingStorageError(result.error);
      }

      migratedConversations += 1;
    }

    if (page.data.length < 500) break;
  }

  // Migrate message sender identities.
  for (let offset = 0; ; offset += 500) {
    const page = await supabase
      .from("messages")
      .select("id,sender_id,sender_auth_id")
      .order("id", { ascending: true })
      .range(offset, offset + 499);

    if (page.error) {
      throw messagingStorageError(page.error);
    }

    if (!page.data?.length) break;

    for (const message of page.data) {
      if (message.sender_auth_id) continue;

      const senderAuthId = identityByMongoId.get(message.sender_id);

      if (!senderAuthId) {
        unresolved += 1;
        continue;
      }

      const result = await supabase
        .from("messages")
        .update({
          sender_auth_id: senderAuthId,
        })
        .eq("id", message.id);

      if (result.error) {
        throw messagingStorageError(result.error);
      }

      migratedMessages += 1;
    }

    if (page.data.length < 500) break;
  }

  console.log(
    `Messaging identity migration complete: ${migratedConversations} conversations, ${migratedMessages} messages updated; ${unresolved} rows await participant sign-in/linking.`,
  );
}

main()
  .catch((error) => {
    console.error(
      "Messaging identity migration failed.",
      error instanceof Error ? error.message : "Unknown error.",
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
