import { errorResponse } from "@/shared/lib/errors";
import { processDeliveryWebhook } from "@/modules/delivery/delivery.service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ integrationId: string }> },
) {
  try {
    const { integrationId } = await params;
    const rawBodyBuffer = Buffer.from(await request.arrayBuffer());
    const result = await processDeliveryWebhook(
      integrationId,
      rawBodyBuffer,
      request.headers.get("x-webhook-timestamp"),
      request.headers.get("x-webhook-signature"),
    );
    return Response.json({ ok: true, ...result });
  } catch (e) {
    return errorResponse(e);
  }
}
