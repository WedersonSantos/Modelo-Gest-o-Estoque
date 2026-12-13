import { prisma } from "@/shared/lib/prisma";
import { assertRole } from "@/shared/lib/auth";
import type { Actor } from "@/shared/types/actor";
import { PDV_ROLES } from "./pdv.rules";

export async function getOperationalData(actor: Actor) {
  assertRole(actor, PDV_ROLES);
  const [tables, menu, orders] = await Promise.all([
    prisma.diningTable.findMany({ where: { organizationId: actor.organizationId }, orderBy: { number: "asc" } }),
    prisma.menuItem.findMany({ where: { organizationId: actor.organizationId, active: true }, select: { id: true, name: true, description: true, price: true }, orderBy: { name: "asc" } }),
    prisma.order.findMany({ where: { organizationId: actor.organizationId, paymentStatus: "PENDING", status: { notIn: ["DRAFT", "CANCELED"] } }, select: { id: true, number: true, tableId: true, type: true, status: true, total: true, paymentStatus: true }, orderBy: { createdAt: "desc" } }),
  ]);
  return JSON.parse(JSON.stringify({ tables, menu, orders, role: actor.role })) as {
    tables: { id: string; number: number; label: string | null; capacity: number | null; status: "FREE" | "OCCUPIED" | "RESERVED" }[];
    menu: { id: string; name: string; description: string | null; price: string }[];
    orders: { id: string; number: number; tableId: string | null; type: string; status: string; total: string; paymentStatus: string }[];
    role: string;
  };
}
