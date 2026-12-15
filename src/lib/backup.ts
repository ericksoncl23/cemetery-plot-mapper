import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { prisma } from "./prisma";
import { PLOT_UPLOADS_DIR } from "./uploads";

export interface ZipEntryInput {
  name: string;
  data: Buffer;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Pure-Node standard ZIP archive builder (DEFLATE method 8 via node:zlib).
 */
export function createZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, "/"), "utf8");
    const raw = entry.data;
    const checksum = crc32(raw);
    const compressed = zlib.deflateRawSync(raw, { level: 6 });

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8
    localHeader.writeUInt16LE(8, 8); // DEFLATE
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, endRecord]);
}

export function resolveSqliteDbPath(): string {
  const raw = process.env.DATABASE_URL || "file:./prisma/dev.db";
  const cleaned = raw.replace(/^file:/i, "");
  return path.isAbsolute(cleaned)
    ? cleaned
    : path.resolve(/*turbopackIgnore: true*/ process.cwd(), cleaned);
}

export async function getBackupHealthStatus() {
  const dbPath = resolveSqliteDbPath();
  let dbSizeBytes = 0;
  try {
    const stat = await fs.stat(dbPath);
    dbSizeBytes = stat.size;
  } catch {
    dbSizeBytes = 0;
  }

  let mediaCount = 0;
  let mediaBytes = 0;
  try {
    const files = await fs.readdir(PLOT_UPLOADS_DIR);
    for (const file of files) {
      const st = await fs.stat(path.join(PLOT_UPLOADS_DIR, file));
      if (st.isFile()) {
        mediaCount += 1;
        mediaBytes += st.size;
      }
    }
  } catch {
    // uploads dir may not exist yet
  }

  const [sections, plots, interments, deeds, auditLogs] = await Promise.all([
    prisma.section.count(),
    prisma.plot.count(),
    prisma.interment.count(),
    prisma.deed.count(),
    prisma.auditLog.count(),
  ]);

  return {
    dbPath: path.basename(dbPath),
    dbSizeBytes,
    mediaCount,
    mediaBytes,
    counts: { sections, plots, interments, deeds, auditLogs },
  };
}

export async function buildBackupArchive(): Promise<{
  filename: string;
  buffer: Buffer;
  summary: { mediaCount: number; plotCount: number; dbIncluded: boolean };
}> {
  const entries: ZipEntryInput[] = [];
  const checksums: Record<string, string> = {};

  // 1. Portable JSON snapshot (sanitized: excludes passwordHash & session tokens)
  const [cemeteries, sections, plots, interments, deeds, staffUsers, auditLogs] =
    await Promise.all([
      prisma.cemetery.findMany(),
      prisma.section.findMany(),
      prisma.plot.findMany(),
      prisma.interment.findMany(),
      prisma.deed.findMany(),
      prisma.staffUser.findMany({
        select: { id: true, email: true, name: true, role: true, createdAt: true },
      }),
      prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 2000 }),
    ]);

  const jsonDump = Buffer.from(
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        cemeteries,
        sections,
        plots,
        interments,
        deeds,
        staffUsers,
        auditLogs,
      },
      null,
      2
    ),
    "utf8"
  );
  entries.push({ name: "database/export.json", data: jsonDump });
  checksums["database/export.json"] = crypto
    .createHash("sha256")
    .update(jsonDump)
    .digest("hex");

  // 2. Raw SQLite database file
  let dbIncluded = false;
  const dbPath = resolveSqliteDbPath();
  try {
    const dbBuf = await fs.readFile(dbPath);
    const entryName = `database/${path.basename(dbPath)}`;
    entries.push({ name: entryName, data: dbBuf });
    checksums[entryName] = crypto
      .createHash("sha256")
      .update(dbBuf)
      .digest("hex");
    dbIncluded = true;
  } catch {
    dbIncluded = false;
  }

  // 3. Plot headstone photo uploads
  let mediaCount = 0;
  try {
    const files = await fs.readdir(PLOT_UPLOADS_DIR);
    for (const file of files) {
      const fullPath = path.join(PLOT_UPLOADS_DIR, file);
      const st = await fs.stat(fullPath);
      if (!st.isFile()) continue;
      const data = await fs.readFile(fullPath);
      const entryName = `uploads/plots/${file}`;
      entries.push({ name: entryName, data });
      checksums[entryName] = crypto
        .createHash("sha256")
        .update(data)
        .digest("hex");
      mediaCount += 1;
    }
  } catch {
    // No media uploaded yet
  }

  // 4. Manifest
  const manifestBuf = Buffer.from(
    JSON.stringify(
      {
        app: "plot-mapper",
        createdAt: new Date().toISOString(),
        dbIncluded,
        counts: {
          cemeteries: cemeteries.length,
          sections: sections.length,
          plots: plots.length,
          interments: interments.length,
          deeds: deeds.length,
          mediaFiles: mediaCount,
        },
        sha256: checksums,
      },
      null,
      2
    ),
    "utf8"
  );
  entries.unshift({ name: "manifest.json", data: manifestBuf });

  const stamp = new Date().toISOString().slice(0, 10);
  return {
    filename: `plot-mapper-backup-${stamp}.zip`,
    buffer: createZipBuffer(entries),
    summary: { mediaCount, plotCount: plots.length, dbIncluded },
  };
}
