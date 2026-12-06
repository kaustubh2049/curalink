import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

const maxBytes = 15 * 1024 * 1024;
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);

export function patientRecordDirectory() {
  return path.resolve(process.env.CURALINK_RECORDS_DIR || path.join(process.cwd(), "data", "patient-records"));
}

function safeStorageName(value: string) {
  if (!/^[a-f0-9-]{36}$/.test(value)) throw new Error("Invalid local record identifier.");
  return `${value}.record`;
}

export function normalizePatientFileName(value: string) {
  const name = path.basename(value.replaceAll("\\", "/")).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 180);
  return name || "patient-record";
}

export function validatePatientFile(type: string, bytes: Uint8Array) {
  if (bytes.byteLength < 1 || bytes.byteLength > maxBytes) return false;
  if (!allowedTypes.has(type)) return false;
  if (type === "application/pdf") return Buffer.from(bytes.slice(0, 5)).toString("ascii") === "%PDF-";
  if (type === "image/png") return Buffer.from(bytes.slice(0, 8)).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export async function writePatientRecord(storageName: string, bytes: Uint8Array) {
  const directory = patientRecordDirectory();
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(path.join(directory, safeStorageName(storageName)), bytes, { flag: "wx", mode: 0o600 });
}

export async function readPatientRecord(storageName: string) {
  return readFile(path.join(patientRecordDirectory(), safeStorageName(storageName)));
}

export async function deletePatientRecordFile(storageName: string) {
  try { await unlink(path.join(patientRecordDirectory(), safeStorageName(storageName))); }
  catch (error) { if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error; }
}

export function newPatientRecordId() { return randomUUID(); }
