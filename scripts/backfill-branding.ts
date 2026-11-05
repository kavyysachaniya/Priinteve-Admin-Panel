// One-off for a company that existed before branding: keeps its logo as an uploaded image and
// skips the first-run wizard if its details are already filled in. Safe to re-run.
import { readFileSync } from "node:fs";
import { prisma } from "../lib/prisma";

async function run() {
  const settings = await prisma.companySettings.findFirst();
  if (!settings) {
    console.log("No company settings yet; nothing to do.");
    return;
  }
  const logo = await prisma.companyAsset.findUnique({ where: { kind: "logo" } });
  if (!logo) {
    const data = readFileSync("public/Logo.png");
    await prisma.companyAsset.create({ data: { kind: "logo", mimeType: "image/png", data } });
    console.log("Stored the existing logo.");
  }
  if (!settings.setupCompletedAt && settings.name) {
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
