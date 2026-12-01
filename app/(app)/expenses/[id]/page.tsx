export const dynamic = "force-dynamic";
import { notFound } from "next/navigation";
import { getExpenseDetail } from "@/lib/services/expenses";
import { listExpenseAttachments } from "@/lib/services/attachments";
import { isStorageConfigured } from "@/lib/services/storage";
import { checkPermission } from "@/lib/auth/session";
import { ExpenseDetail } from "@/components/expenses/expense-detail";
import { ExpenseBills } from "@/components/expenses/expense-bills";
import { PageHeader } from "@/components/shared/page-header";

export const metadata = { title: "Expense Details" };

export default async function ExpenseDetailPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const expense = await getExpenseDetail(id);

  if (!expense) {
    notFound();
  }

  const [bills, canEdit] = await Promise.all([listExpenseAttachments(expense.id), checkPermission("expenses:edit")]);

  return (
    <div className="space-y-6">
      <PageHeader title={`Expense ${expense.number}`} backHref="/expenses" />
      <ExpenseDetail expense={expense} />
      <ExpenseBills
        expenseId={expense.id}
        bills={bills.map((b) => ({ ...b, createdAt: b.createdAt.toISOString() }))}
        canEdit={canEdit}
        storageConfigured={isStorageConfigured()}
      />
    </div>
  );
}
