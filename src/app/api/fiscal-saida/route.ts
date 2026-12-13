import { getActor } from "@/shared/lib/auth";
import { errorResponse } from "@/shared/lib/errors";
import { getFiscalData } from "@/modules/fiscal-emission/fiscal-emission.service";

export async function GET() {
  try {
    const actor = await getActor();
    return Response.json(await getFiscalData(actor));
  } catch (e) {
    return errorResponse(e);
  }
}
