import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  canWriteStaffRole,
  createSessionToken,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from "../src/lib/auth";
import {
  createIntermentSchema,
  createPlotSchema,
  createUserSchema,
} from "../src/lib/validation";
import { crc32, createZipBuffer } from "../src/lib/backup";

describe("auth, validation, and backup utilities", () => {
  it("hashes and verifies passwords with scrypt", () => {
    const hash = hashPassword("SuperSecret123!");
    assert.equal(verifyPassword("SuperSecret123!", hash), true);
    assert.equal(verifyPassword("WrongPassword", hash), false);
  });

  it("signs, verifies, and rejects tampered or expired session tokens", () => {
    const user = {
      id: "u1",
      email: "admin@example.com",
      name: "Admin",
      role: "ADMIN",
    };
    const token = createSessionToken(user, { sid: "s1", tokenVersion: 2 });
    const parsed = verifySessionToken(token);
    assert.ok(parsed);
    assert.equal(parsed.id, "u1");
    assert.equal(parsed.sid, "s1");
    assert.equal(parsed.tv, 2);

    // Tampered signature
    assert.equal(verifySessionToken(`${token}x`), null);

    // Expired token
    const expired = createSessionToken(user, { ttlSeconds: -10 });
    assert.equal(verifySessionToken(expired), null);
  });

  it("enforces read-only VIEWER role vs write roles", () => {
    assert.equal(canWriteStaffRole("ADMIN"), true);
    assert.equal(canWriteStaffRole("SEXTON"), true);
    assert.equal(canWriteStaffRole("TRUSTEE"), true);
    assert.equal(canWriteStaffRole("VIEWER"), false);
  });

  it("validates plot, interment, and user payloads with Zod", () => {
    const badPlot = createPlotSchema.safeParse({
      cemeteryId: "c1",
      sectionId: "s1",
      plotNumber: "",
      lat: 200, // invalid latitude
      lng: -88,
    });
    assert.equal(badPlot.success, false);

    const goodPlot = createPlotSchema.safeParse({
      cemeteryId: "c1",
      sectionId: "s1",
      plotNumber: "A-101",
      lat: 40.11,
      lng: -88.24,
    });
    assert.equal(goodPlot.success, true);

    const badUser = createUserSchema.safeParse({
      email: "not-an-email",
      name: "Test",
      password: "123",
    });
    assert.equal(badUser.success, false);

    const goodInterment = createIntermentSchema.safeParse({
      plotId: "p1",
      firstName: "Jane",
      lastName: "Doe",
      intermentType: "CREMATION",
    });
    assert.equal(goodInterment.success, true);
  });

  it("builds a valid ZIP archive with PK headers and deterministic CRC32", () => {
    assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);

    const zip = createZipBuffer([
      { name: "manifest.json", data: Buffer.from('{"ok":true}', "utf8") },
      { name: "database/export.json", data: Buffer.from("[]", "utf8") },
    ]);
    // Standard ZIP local file header signature 0x04034b50
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
    // Standard EOCD signature 0x06054b50 at end
    assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
    assert.equal(zip.readUInt16LE(zip.length - 12), 2);
  });
});
