import { isAdminOrAgentRequest } from "@/lib/admin-auth";
import { listFeedbackReports } from "@/lib/feedback-reports";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_STATUSES,
  type FeedbackCategory,
  type FeedbackStatus,
} from "@/lib/feedback-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAdminOrAgentRequest(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);
  const statusParam = url.searchParams.get("status") ?? "all";
  const categoryParam = url.searchParams.get("category") ?? "all";
  const limitParam = Number(url.searchParams.get("limit") ?? 100);

  const status: FeedbackStatus | "all" = (FEEDBACK_STATUSES as readonly string[]).includes(
    statusParam,
  )
    ? (statusParam as FeedbackStatus)
    : "all";
  const category: FeedbackCategory | "all" = (FEEDBACK_CATEGORIES as readonly string[]).includes(
    categoryParam,
  )
    ? (categoryParam as FeedbackCategory)
    : "all";

  const result = await listFeedbackReports({
    status,
    category,
    limit: Number.isFinite(limitParam) ? limitParam : 100,
  });
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
