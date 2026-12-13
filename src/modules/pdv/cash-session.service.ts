import { z } from "zod";
import { prisma, transaction } from "@/shared/lib/prisma";
import { type Actor, assertRole } from "@/shared/lib/auth";
import { assert, DomainError } from "@/shared/lib/errors";
import { audit } from "@/shared/lib/audit";
import { money } from "@/shared/lib/money";
import { CASH_MANAGER_ROLES, PDV_ROLES } from "./pdv.rules";

const openSchema = z.object({
  openingBalance: z
    .string()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, "Informe um valor monetário válido.")
    .refine((v) => money(v).gte(0), "Saldo inicial deve ser zero ou positivo."),
  notes: z.string().trim().max(500).optional(),
});

const closeSchema = z.object({
  closingBalance: z
    .string()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, "Informe um valor monetário válido.")
    .refine((v) => money(v).gte(0), "Saldo de fechamento deve ser zero ou positivo."),
  notes: z.string().trim().max(500).optional(),
});

export async function getCurrentCashSession(actor: Actor) {
  assertRole(actor, PDV_ROLES);
  return prisma.cashSession.findFirst({
    where: { organizationId: actor.organizationId, status: "OPEN" },
    include: { openedBy: { select: { id: true, name: true } } },
  });
}

export async function getCashSessionHistory(actor: Actor) {
  assertRole(actor, CASH_MANAGER_ROLES);
  return prisma.cashSession.findMany({
    where: { organizationId: actor.organizationId },
    include: {
      openedBy: { select: { id: true, name: true } },
      closedBy: { select: { id: true, name: true } },
    },
    orderBy: { openedAt: "desc" },
    take: 50,
  });
}

export async function openCashSession(actor: Actor, input: unknown) {
  assertRole(actor, CASH_MANAGER_ROLES);
  const d = openSchema.parse(input);
  return transaction(async (tx) => {
    const existing = await tx.cashSession.findFirst({
      where: { organizationId: actor.organizationId, status: "OPEN" },
    });
    assert(!existing, "Já existe um caixa aberto. Feche-o antes de abrir outro.", 409);
    const session = await tx.cashSession.create({
      data: {
        organizationId: actor.organizationId,
        openedById: actor.userId,
        openingBalance: money(d.openingBalance),
        expectedBalance: money(d.openingBalance),
        notes: d.notes,
      },
    });
    await audit(tx, actor, "CASH_SESSION_OPENED", "CashSession", session.id, {
      openingBalance: d.openingBalance,
    });
    return session;
  });
}

export async function closeCashSession(actor: Actor, input: unknown) {
  assertRole(actor, CASH_MANAGER_ROLES);
  const d = closeSchema.parse(input);
  return transaction(async (tx) => {
    const session = await tx.cashSession.findFirst({
      where: { organizationId: actor.organizationId, status: "OPEN" },
    });
    assert(session, "Nenhum caixa aberto encontrado.", 404);
    // R2: block closing while there are unpaid active orders
    const unpaidCount = await tx.order.count({
      where: {
        organizationId: actor.organizationId,
        paymentStatus: "PENDING",
        status: { notIn: ["DRAFT", "CANCELED"] },
      },
    });
    if (unpaidCount > 0) {
      throw new DomainError(
        `Há ${unpaidCount} pedido(s) ativo(s) não pago(s). Pague-os antes de fechar o caixa.`,
        409
      );
    }
    const updated = await tx.cashSession.update({
      where: { id_organizationId: { id: session.id, organizationId: actor.organizationId } },
      data: {
        status: "CLOSED",
        closedById: actor.userId,
        closingBalance: money(d.closingBalance),
        closedAt: new Date(),
        notes: d.notes !== undefined ? d.notes : session.notes,
      },
    });
    await audit(tx, actor, "CASH_SESSION_CLOSED", "CashSession", session.id, {
      closingBalance: d.closingBalance,
      expectedBalance: session.expectedBalance.toString(),
    });
    return updated;
  });
}
