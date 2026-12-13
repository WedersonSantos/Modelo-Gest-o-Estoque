import { z } from "zod";
import { Prisma } from "@prisma/client";
import { transaction } from "@/shared/lib/prisma";
import { type Actor, assertRole } from "@/shared/lib/auth";
import { assert, DomainError } from "@/shared/lib/errors";
import { audit } from "@/shared/lib/audit";
import { money, dec, quantity as qty } from "@/shared/lib/money";
import { validatePaymentsSum, calculateChange, PDV_ROLES } from "./pdv.rules";
import { financeRepository } from "@/modules/finance/repositories/financial-entry.repository";

const paymentItemSchema = z.object({
  method: z.enum(["CASH", "CREDIT", "DEBIT", "PIX"]),
  amount: z
    .string()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, "Informe um valor monetário válido.")
    .refine((v) => money(v).gt(0), "O valor de cada pagamento deve ser positivo."),
  receivedAmount: z
    .string()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, "Informe um valor monetário válido.")
    .optional(),
  splitIndex: z.number().int().min(1).optional(),
  splitTotal: z.number().int().min(1).optional(),
});

export const payOrderSchema = z.object({
  orderId: z.string().min(1),
  cashSessionId: z.string().min(1),
  payments: z.array(paymentItemSchema).min(1).max(10),
});

export async function payOrder(actor: Actor, input: unknown) {
  assertRole(actor, PDV_ROLES);
  const d = payOrderSchema.parse(input);
  return transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: d.orderId, organizationId: actor.organizationId },
      include: { payments: true, items: { select: { menuItemId: true, quantity: true } } },
    });
    assert(order, "Pedido não encontrado.", 404);
    if (order.status === "CANCELED") throw new DomainError("Não é possível pagar um pedido cancelado.", 409);
    if (order.status === "DRAFT") throw new DomainError("O pedido ainda está em rascunho. Envie-o para a cozinha primeiro.", 409);

    // R3: idempotency — return existing payments without side effects
    if (order.paymentStatus === "PAID" || order.paidAt !== null) {
      return { idempotent: true as const, payments: order.payments };
    }

    const session = await tx.cashSession.findFirst({
      where: { id: d.cashSessionId, organizationId: actor.organizationId },
    });
    assert(session, "Sessão de caixa não encontrada.", 404);
    if (session.status !== "OPEN") throw new DomainError("O caixa informado já está fechado.", 409);

    // Parse and validate each payment amount
    const parsedPayments = d.payments.map((p) => {
      const amount = money(p.amount);
      let receivedAmount: Prisma.Decimal | null = null;
      let changeAmount: Prisma.Decimal | null = null;
      if (p.method === "CASH" && p.receivedAmount) {
        receivedAmount = money(p.receivedAmount);
        changeAmount = calculateChange(amount, receivedAmount);
      }
      return { ...p, amount, receivedAmount, changeAmount };
    });

    // R4: validate sum equals order total
    validatePaymentsSum(parsedPayments, order.total);

    const now = new Date();
    const payments = await Promise.all(
      parsedPayments.map((p, i) =>
        tx.orderPayment.create({
          data: {
            organizationId: actor.organizationId,
            orderId: d.orderId,
            cashSessionId: d.cashSessionId,
            method: p.method,
            amount: p.amount,
            receivedAmount: p.receivedAmount,
            changeAmount: p.changeAmount,
            splitIndex: p.splitIndex ?? (parsedPayments.length > 1 ? i + 1 : null),
            splitTotal: p.splitTotal ?? (parsedPayments.length > 1 ? parsedPayments.length : null),
            paidById: actor.userId,
            paidAt: now,
          },
        })
      )
    );

    // Mark order as paid
    await tx.order.updateMany({
      where: { id: d.orderId, organizationId: actor.organizationId },
      data: { paymentStatus: "PAID", paidAt: now },
    });

    // Update cash session expected balance
    const totalAmount = parsedPayments.reduce((s, p) => s.plus(p.amount), dec(0));
    await tx.cashSession.update({
      where: { id_organizationId: { id: d.cashSessionId, organizationId: actor.organizationId } },
      data: { expectedBalance: money(session.expectedBalance.plus(totalAmount)) },
    });

    // Financial entry — INCOME, upsert category to avoid missing config
    const salesCat = await financeRepository.salesCategory(tx, actor.organizationId);
    await financeRepository.create(tx, {
      organizationId: actor.organizationId,
      categoryId: salesCat.id,
      type: "INCOME",
      description: `Venda #${order.number}`,
      amount: order.total,
      status: "PAID",
      paidAt: now,
      dueDate: now,
      referenceType: "ORDER",
      referenceId: d.orderId,
      createdBy: actor.userId,
    });

    // Release table if it has no other unpaid active orders
    if (order.tableId) {
      const otherOpen = await tx.order.count({
        where: {
          organizationId: actor.organizationId,
          tableId: order.tableId,
          id: { not: d.orderId },
          paymentStatus: "PENDING",
          status: { notIn: ["DRAFT", "CANCELED"] },
        },
      });
      if (otherOpen === 0) {
        await tx.diningTable.updateMany({
          where: { id: order.tableId, organizationId: actor.organizationId },
          data: { status: "FREE" },
        });
      }
    }

    await audit(tx, actor, "ORDER_PAID", "Order", d.orderId, {
      total: order.total.toString(),
      methods: d.payments.map((p) => p.method),
    });

    // Stock deduction — idempotent via stockDeductedAt
    if (!order.stockDeductedAt) {
      const menuItemIds = [...new Set(order.items.map((i) => i.menuItemId))];
      const ingredients = await tx.menuItemIngredient.findMany({
        where: { organizationId: actor.organizationId, menuItemId: { in: menuItemIds } },
        include: { product: { select: { id: true, name: true, currentStock: true } } },
      });

      if (ingredients.length > 0) {
        // Aggregate consumption per productId
        const consumption = new Map<string, { product: { id: string; name: string; currentStock: Prisma.Decimal }; total: Prisma.Decimal }>();
        for (const ing of ingredients) {
          const orderQty = order.items
            .filter((oi) => oi.menuItemId === ing.menuItemId)
            .reduce((s, oi) => s.plus(oi.quantity), dec(0));
          const consumed = qty(ing.quantity.times(orderQty));
          const existing = consumption.get(ing.productId);
          if (existing) {
            existing.total = qty(existing.total.plus(consumed));
          } else {
            consumption.set(ing.productId, { product: ing.product, total: consumed });
          }
        }

        for (const [productId, { product, total }] of consumption.entries()) {
          const stockBefore = product.currentStock;
          const stockAfter = qty(stockBefore.minus(total));

          await tx.stockMovement.create({
            data: {
              organizationId: actor.organizationId,
              productId,
              type: "CONSUMPTION",
              direction: "OUT",
              quantity: total,
              unitCost: dec(0),
              totalCost: dec(0),
              stockBefore,
              stockAfter,
              referenceType: "ORDER_SALE",
              referenceId: d.orderId,
              createdBy: actor.userId,
            },
          });

          await tx.product.update({
            where: { id_organizationId: { id: productId, organizationId: actor.organizationId } },
            data: { currentStock: stockAfter },
          });

          // R9: audit when resulting balance is negative
          if (stockAfter.lessThan(0)) {
            await audit(tx, actor, "STOCK_NEGATIVE_AFTER_SALE", "Product", productId, {
              productId,
              productName: product.name,
              requestedQuantity: total.toFixed(4),
              previousBalance: stockBefore.toFixed(4),
              resultingBalance: stockAfter.toFixed(4),
              orderId: d.orderId,
            });
          }
        }
      }

      await tx.order.update({
        where: { id_organizationId: { id: d.orderId, organizationId: actor.organizationId } },
        data: { stockDeductedAt: now },
      });
    }

    return { idempotent: false as const, payments };
  });
}
