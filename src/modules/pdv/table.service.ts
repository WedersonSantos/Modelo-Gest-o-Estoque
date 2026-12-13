import { z } from "zod";
import { prisma, transaction } from "@/shared/lib/prisma";
import { type Actor, assertRole } from "@/shared/lib/auth";
import { assert } from "@/shared/lib/errors";
import { audit } from "@/shared/lib/audit";
import { PDV_ROLES } from "./pdv.rules";

const saveTableSchema = z.object({
  id: z.string().min(1).optional(),
  number: z.coerce.number().int().min(1).max(9999),
  label: z.string().trim().max(60).optional(),
  capacity: z.coerce.number().int().min(1).max(100).optional(),
});

const updateTableStatusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["FREE", "OCCUPIED", "RESERVED"]),
});

export async function listTables(actor: Actor) {
  assertRole(actor, PDV_ROLES);
  return prisma.diningTable.findMany({
    where: { organizationId: actor.organizationId },
    orderBy: { number: "asc" },
  });
}

export async function saveTable(actor: Actor, input: unknown) {
  assertRole(actor, ["OWNER", "ADMIN"]);
  const d = saveTableSchema.parse(input);
  return transaction(async (tx) => {
    if (d.id) {
      assert(
        await tx.diningTable.findFirst({ where: { id: d.id, organizationId: actor.organizationId } }),
        "Mesa não encontrada.",
        404
      );
      const updated = await tx.diningTable.update({
        where: { id_organizationId: { id: d.id, organizationId: actor.organizationId } },
        data: { number: d.number, label: d.label ?? null, capacity: d.capacity ?? null },
      });
      await audit(tx, actor, "TABLE_UPDATED", "DiningTable", updated.id, { number: d.number });
      return updated;
    }
    const created = await tx.diningTable.create({
      data: { organizationId: actor.organizationId, number: d.number, label: d.label, capacity: d.capacity },
    });
    await audit(tx, actor, "TABLE_CREATED", "DiningTable", created.id, { number: d.number });
    return created;
  });
}

export async function updateTableStatus(actor: Actor, input: unknown) {
  assertRole(actor, PDV_ROLES);
  const d = updateTableStatusSchema.parse(input);
  return transaction(async (tx) => {
    assert(
      await tx.diningTable.findFirst({ where: { id: d.id, organizationId: actor.organizationId } }),
      "Mesa não encontrada.",
      404
    );
    const updated = await tx.diningTable.update({
      where: { id_organizationId: { id: d.id, organizationId: actor.organizationId } },
      data: { status: d.status },
    });
    await audit(tx, actor, "TABLE_STATUS_CHANGED", "DiningTable", d.id, { status: d.status });
    return updated;
  });
}
