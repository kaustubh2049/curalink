import { beforeEach, describe, expect, it, vi } from "vitest";

const { getCurrentUser } = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/server/auth/session", () => ({
  getCurrentUser,
}));

import { requireRole, requireUser } from "@/server/auth/guards";

describe("authorization guards", () => {
  beforeEach(() => {
    getCurrentUser.mockReset();
  });

  it("rejects unauthenticated access", async () => {
    getCurrentUser.mockResolvedValue(null);
    await expect(requireUser()).rejects.toMatchObject({ status: 401 });
  });

  it("rejects suspended users", async () => {
    getCurrentUser.mockResolvedValue({
      status: "suspended",
      role: "patient",
      onboardingStatus: "complete",
    });
    await expect(requireUser()).rejects.toMatchObject({ status: 403 });
  });

  it("rejects deletion-pending users", async () => {
    getCurrentUser.mockResolvedValue({
      status: "deletion_pending",
      role: "patient",
      onboardingStatus: "complete",
    });
    await expect(requireUser()).rejects.toMatchObject({ status: 403 });
  });

  it("rejects the wrong role", async () => {
    getCurrentUser.mockResolvedValue({
      status: "active",
      role: "patient",
      onboardingStatus: "complete",
    });
    await expect(requireRole(["clinician"])).rejects.toMatchObject({
      status: 403,
    });
  });

  it("allows an active complete user with the expected role", async () => {
    const user = {
      status: "active",
      role: "patient",
      onboardingStatus: "complete",
    };
    getCurrentUser.mockResolvedValue(user);
    await expect(requireRole(["patient"])).resolves.toBe(user);
  });
});
