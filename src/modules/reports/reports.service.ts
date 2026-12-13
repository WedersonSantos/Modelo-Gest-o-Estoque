import { type Actor, assertRole } from "@/shared/lib/auth";
import { prisma } from "@/shared/lib/prisma";

const REPORT_ROLES = ["OWNER", "ADMIN", "OPERATOR", "VIEWER"] as const;

const dateRe = /^\d{4}-\d{2}-\d{2}$/;

function parseRange(from: string | null, to: string | null) {
  const toDate = to && dateRe.test(to) ? new Date(`${to}T23:59:59.999Z`) : new Date();
  const fromDate =
    from && dateRe.test(from)
      ? new Date(`${from}T00:00:00.000Z`)
      : new Date(toDate.getTime() - 30 * 24 * 60 * 60 * 1000);
  return { fromDate, toDate };
}

export async function getOperationalReport(actor: Actor, from: string | null, to: string | null) {
  assertRole(actor, [...REPORT_ROLES]);

  const { fromDate, toDate } = parseRange(from, to);
  const orgId = actor.organizationId;

  // topItems — ranking of most sold menu items
  const orderItemsRaw = await prisma.orderItem.groupBy({
    by: ["menuItemId", "name"],
    where: {
      organizationId: orgId,
      order: {
        paymentStatus: "PAID",
        status: { notIn: ["DRAFT", "CANCELED"] },
        paidAt: { gte: fromDate, lte: toDate },
      },
    },
    _sum: { quantity: true, totalPrice: true },
    orderBy: { _sum: { totalPrice: "desc" } },
    take: 20,
  });

  const topItems = orderItemsRaw.map((r) => ({
    menuItemId: r.menuItemId,
    name: r.name,
    quantitySold: String(r._sum?.quantity ?? 0),
    totalRevenue: (r._sum?.totalPrice ?? 0).toString(),
  }));

  // peakHours — using raw SQL for AT TIME ZONE
  const peakRaw = await prisma.$queryRaw<{ hour: number; ordersCount: bigint; totalRevenue: string }[]>`
    SELECT
      EXTRACT(HOUR FROM "paidAt" AT TIME ZONE 'America/Sao_Paulo')::int AS hour,
      COUNT(*)::bigint AS "ordersCount",
      SUM("total")::text AS "totalRevenue"
    FROM "Order"
    WHERE
      "organizationId" = ${orgId}
      AND "paymentStatus" = 'PAID'
      AND "status" NOT IN ('DRAFT', 'CANCELED')
      AND "paidAt" >= ${fromDate}
      AND "paidAt" <= ${toDate}
    GROUP BY hour
    ORDER BY hour
  `;

  const peakHours = peakRaw.map((r) => ({
    hour: r.hour,
    ordersCount: Number(r.ordersCount),
    totalRevenue: r.totalRevenue ?? "0",
  }));

  // channelVolume — by order type
  const channelRaw = await prisma.order.groupBy({
    by: ["type"],
    where: {
      organizationId: orgId,
      paymentStatus: "PAID",
      status: { notIn: ["DRAFT", "CANCELED"] },
      paidAt: { gte: fromDate, lte: toDate },
    },
    _count: { _all: true },
    _sum: { total: true },
  });

  const channelVolume = channelRaw.map((r) => ({
    channel: r.type,
    ordersCount: r._count?._all ?? 0,
    totalRevenue: (r._sum?.total ?? 0).toString(),
  }));

  return { from: fromDate.toISOString(), to: toDate.toISOString(), topItems, peakHours, channelVolume };
}
