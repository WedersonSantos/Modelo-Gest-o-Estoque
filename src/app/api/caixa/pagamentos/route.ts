import { getActor, assertRole } from "@/shared/lib/auth";
import { prisma } from "@/shared/lib/prisma";
import { errorResponse } from "@/shared/lib/errors";
import { PDV_ROLES } from "@/modules/pdv/pdv.rules";

export async function GET() {
  try {
    const actor = await getActor();
    assertRole(actor, PDV_ROLES);
    const session = await prisma.cashSession.findFirst({ where: { organizationId: actor.organizationId, status: "OPEN" }, select: { id: true } });
    if (!session) return Response.json([]);
    const payments = await prisma.orderPayment.findMany({ where: { organizationId: actor.organizationId, cashSessionId: session.id }, select: { id: true, method: true, amount: true, paidAt: true }, orderBy: { paidAt: "desc" } });
    return Response.json(JSON.parse(JSON.stringify(payments)));
  } catch (error) { return errorResponse(error); }
}
