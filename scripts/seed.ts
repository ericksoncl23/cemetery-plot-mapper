import { seedDatabase } from "../src/lib/seed-data";
import { prisma } from "../src/lib/prisma";

async function main() {
  const result = await seedDatabase(true);
  console.log(result);
  const counts = {
    cemeteries: await prisma.cemetery.count(),
    sections: await prisma.section.count(),
    plots: await prisma.plot.count(),
    deeds: await prisma.deed.count(),
    interments: await prisma.interment.count(),
  };
  console.log("Database counts:", counts);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
