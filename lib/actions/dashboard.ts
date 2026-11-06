"use server";

import { getRevenueExpenseSeries, type RevenueRange } from "@/lib/services/dashboard";
import { requirePermission } from "@/lib/auth/session";

export async function getRevenueSeriesAction(range: RevenueRange) {
  await requirePermission("finance:view");
  return getRevenueExpenseSeries(range);
}
