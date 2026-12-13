import { getActor } from "@/shared/lib/auth";
import { errorResponse } from "@/shared/lib/errors";
import { getOperationalReport } from "@/modules/reports/reports.service";

export async function GET(request: Request) {
  try {
    const actor = await getActor();
    const q = new URL(request.url).searchParams;
    const report = await getOperationalReport(actor, q.get("from"), q.get("to"));
    return Response.json(report);
  } catch (e) {
    return errorResponse(e);
  }
}
