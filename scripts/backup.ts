import fs from "node:fs/promises";
import path from "node:path";
import { buildBackupArchive } from "../src/lib/backup";

async function main() {
  const outDir = path.resolve(process.cwd(), "backups");
  await fs.mkdir(outDir, { recursive: true });

  const { buffer, summary } = await buildBackupArchive();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outPath = path.join(outDir, `plot-mapper-backup-${stamp}.zip`);
  await fs.writeFile(outPath, buffer);

  console.log(
    `Backup written to ${outPath} (${(buffer.length / 1024).toFixed(1)} KB; plots=${summary.plotCount}, media=${summary.mediaCount}, db=${summary.dbIncluded})`
  );
}

main().catch((err) => {
  console.error("Backup failed:", err);
  process.exit(1);
});
