"use server";

import { getRevenueExpenseSeries, type RevenueRange } from "@/lib/services/dashboard";
import { AuthorizationError, requireAuth } from "@/lib/auth/session";

export async function getRevenueSeriesAction(range: RevenueRange) {
  const user = await requireAuth();
  if (user.role === "CLIENT") throw new AuthorizationError();
  return getRevenueExpenseSeries(range);
}
