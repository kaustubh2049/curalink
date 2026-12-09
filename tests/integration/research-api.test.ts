import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const mocks = vi.hoisted(() => ({ requireApprovedClinician: vi.fn(), connectDB: vi.fn() }));
vi.mock("@/server/auth/guards", () => ({ requireApprovedClinician: mocks.requireApprovedClinician }));
vi.mock("@/server/db/mongodb", () => ({ default: mocks.connectDB }));

import { GET as listDocuments } from "@/app/api/v1/clinician/research/documents/route";
import { GET as getConversation, PATCH as updateConversation, DELETE as deleteConversation } from "@/app/api/v1/clinician/research/conversations/[conversationId]/route";
import { POST as createConversation } from "@/app/api/v1/clinician/research/conversations/route";
import ResearchDocument from "@/server/models/ResearchDocument";
import ResearchConversation from "@/server/models/ResearchConversation";

let mongo: MongoMemoryServer;
const clinicianA = new mongoose.Types.ObjectId();
const clinicianB = new mongoose.Types.ObjectId();
beforeAll(async () => { mongo = await MongoMemoryServer.create(); await mongoose.connect(mongo.getUri()); });
beforeEach(async () => {
  await Promise.all([ResearchDocument.deleteMany({}), ResearchConversation.deleteMany({})]);
  mocks.connectDB.mockResolvedValue(undefined);
  mocks.requireApprovedClinician.mockReset();
});
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

function jsonRequest(url: string, body: unknown) {
  return new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}
function context(conversationId: string) { return { params: Promise.resolve({ conversationId }) }; }

describe("clinician Research Assistant ownership", () => {
  it("lists only the authenticated clinician's PDFs", async () => {
    mocks.requireApprovedClinician.mockResolvedValue({ _id: clinicianA });
    await ResearchDocument.create([
      { clinicianId: clinicianA, ragDocumentId: "doc-a", originalName: "a.pdf", storageReference: "ref-a", fileSize: 20, pageCount: 1, mimeType: "application/pdf", status: "indexed", chunkCount: 1, uploadedAt: new Date() },
      { clinicianId: clinicianB, ragDocumentId: "doc-b", originalName: "b.pdf", storageReference: "ref-b", fileSize: 20, pageCount: 1, mimeType: "application/pdf", status: "indexed", chunkCount: 1, uploadedAt: new Date() },
    ]);
    const response = await listDocuments(new Request("http://localhost/api/v1/clinician/research/documents"));
    expect((await response.json()).data.map((item: { filename: string }) => item.filename)).toEqual(["a.pdf"]);
  });

  it("creates conversations under the server-derived clinician identity", async () => {
    mocks.requireApprovedClinician.mockResolvedValue({ _id: clinicianA });
    const response = await createConversation(jsonRequest("http://localhost/api/v1/clinician/research/conversations", {}));
    expect(response.status).toBe(201);
    const data = (await response.json()).data;
    expect(await ResearchConversation.exists({ _id: data.id, clinicianId: clinicianA })).toBeTruthy();
    expect(await ResearchConversation.exists({ _id: data.id, clinicianId: clinicianB })).toBeFalsy();
  });

  it("prevents reading, renaming, or deleting another clinician's conversation", async () => {
    mocks.requireApprovedClinician.mockResolvedValue({ _id: clinicianA });
    const item = await ResearchConversation.create({ clinicianId: clinicianB, title: "Private conversation", searchScope: "library", messages: [] });
    const ctx = context(item._id.toString());
    expect((await getConversation(new Request("http://localhost"), ctx)).status).toBe(404);
    expect((await updateConversation(jsonRequest("http://localhost", { title: "stolen" }), ctx)).status).toBe(404);
    expect((await deleteConversation(new Request("http://localhost"), ctx)).status).toBe(404);
    expect((await ResearchConversation.findById(item._id))?.title).toBe("Private conversation");
  });

  it("rejects selected PDFs not owned by the clinician", async () => {
    mocks.requireApprovedClinician.mockResolvedValue({ _id: clinicianA });
    const conversation = await ResearchConversation.create({ clinicianId: clinicianA, title: "Selection test", searchScope: "library", messages: [] });
    const document = await ResearchDocument.create({ clinicianId: clinicianB, ragDocumentId: "private-doc", originalName: "private.pdf", storageReference: "ref-private", fileSize: 20, pageCount: 1, mimeType: "application/pdf", status: "indexed", chunkCount: 1, uploadedAt: new Date() });
    const response = await updateConversation(jsonRequest("http://localhost", { selectedDocumentIds: [document._id.toString()], searchScope: "selected" }), context(conversation._id.toString()));
    expect(response.status).toBe(403);
  });
});
