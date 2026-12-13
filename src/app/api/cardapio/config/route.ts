import { getActor } from "@/shared/lib/auth";
import { errorResponse } from "@/shared/lib/errors";
import { getPublicMenuConfig } from "@/modules/menu-public/menu-public.service";

export async function GET() {
  try {
    const actor = await getActor();
    const config = await getPublicMenuConfig(actor);
    return Response.json(config);
  } catch (e) {
    return errorResponse(e);
  }
}
