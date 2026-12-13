import { getActor } from "@/shared/lib/auth";
import { errorResponse } from "@/shared/lib/errors";
import { getCurrentCashSession, getCashSessionHistory } from "@/modules/pdv/cash-session.service";

export async function GET(request: Request) {
  try {
    const actor = await getActor();
    const url = new URL(request.url);
    if (url.searchParams.get("history") === "1") {
      const history = await getCashSessionHistory(actor);
      return Response.json(JSON.parse(JSON.stringify(history)));
    }
    const session = await getCurrentCashSession(actor);
    return Response.json(JSON.parse(JSON.stringify({ session })));
  } catch (e) {
    return errorResponse(e);
  }
}
