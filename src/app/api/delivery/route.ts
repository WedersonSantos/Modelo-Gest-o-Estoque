import { getActor } from "@/shared/lib/auth";
import { errorResponse } from "@/shared/lib/errors";
import { getDeliveryData } from "@/modules/delivery/delivery.service";

export async function GET() {
  try {
    const actor = await getActor();
    return Response.json(await getDeliveryData(actor));
  } catch (e) {
    return errorResponse(e);
  }
}
