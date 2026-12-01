import User from "@/server/models/User";
import connectDB from "@/server/db/mongodb";
interface GoogleUserInput {
  googleSubject: string;
  email: string;
  name: string;
  image?: string;
}

export async function provisionGoogleUser(
  input: GoogleUserInput,
): Promise<boolean> {
  await connectDB();
  const email = input.email.trim().toLowerCase();

  try {
    const existingUser = await User.findOne({
      googleSubject: input.googleSubject,
    });

    if (existingUser) {
      await User.updateOne(
        { _id: existingUser._id },
        { $set: { name: input.name.trim(), image: input.image } },
      );
      return true;
    }

    const emailOwner = await User.findOne({ email });

    // Never automatically link different Google identities
    // just because they share an email address.
    if (emailOwner) {
      return false;
    }

    await User.create({
      googleSubject: input.googleSubject,
      email,
      name: input.name.trim(),
      image: input.image,
      role: "unassigned",
      onboardingStatus: "incomplete",
      status: "active",
    });

    return true;
  } catch (error) {
    // A concurrent registration may have created the same
    // Google identity or email. Do not silently link accounts.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      const existingUser = await User.findOne({
        googleSubject: input.googleSubject,
      });

      return Boolean(existingUser);
    }

    throw error;
  }
}
