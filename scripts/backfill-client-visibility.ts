// Run ONCE, straight after the sharing columns are added. New columns default to staff-only, so what
// clients created themselves must be marked shared or it would vanish from their view. Don't re-run:
// it would re-share anything staff have since made internal.
import { prisma } from "../lib/prisma";

async function run() {
  const tasks = await prisma.task.updateMany({ where: { createdByRole: "CLIENT", clientVisible: false }, data: { clientVisible: true } });
  const comments = await prisma.taskComment.updateMany({ where: { author: { role: "CLIENT" }, internal: true }, data: { internal: false } });
  const clients = await prisma.user.findMany({ where: { role: "CLIENT" }, select: { id: true } });
  const files = await prisma.attachment.updateMany({
    where: { uploadedById: { in: clients.map((c) => c.id) }, internal: true },
    data: { internal: false },
  });
  console.log(`Shared ${tasks.count} tasks, ${comments.count} comments, ${files.count} files.`);
}

run()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
