// Run ONCE, only on the Priinteve database: keeps its logo as an uploaded image and skips the first-run
// wizard. Never run it for a new company, which must get neither that logo nor a skipped wizard.
import { readFileSync } from "node:fs";
import { prisma } from "../lib/prisma";

async function run() {
  const settings = await prisma.companySettings.findFirst();
  if (!settings) {
    console.log("No company settings yet; nothing to do.");
    return;
  }
  const data = readFileSync("public/Logo.png");
  for (const kind of ["logo", "favicon"]) {
    if (await prisma.companyAsset.findFirst({ where: { kind } })) continue;
    await prisma.companyAsset.create({ data: { kind, mimeType: "image/png", data } });
    console.log(`Stored the existing ${kind}.`);
  }
  if (!settings.setupCompletedAt) {
    await prisma.companySettings.update({ where: { id: settings.id }, data: { setupCompletedAt: new Date() } });
    console.log("Marked setup as complete.");
  }
}

run()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
