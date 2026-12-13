import { Prisma } from "@prisma/client";
import type { Role } from "@prisma/client";
import { DomainError } from "@/shared/lib/errors";
import { money, dec } from "@/shared/lib/money";

export const PDV_ROLES: readonly Role[] = ["OWNER", "ADMIN", "OPERATOR"];
export const CASH_MANAGER_ROLES: readonly Role[] = ["OWNER", "ADMIN"];

/**
 * Splits a total evenly into `parts` pieces.
 * The residual cent (from rounding) is added to the last piece.
 * Example: 100.00 / 3 → [33.33, 33.33, 33.34]
 */
export function splitEvenly(total: Prisma.Decimal, parts: number): Prisma.Decimal[] {
  if (!Number.isInteger(parts) || parts < 1) throw new DomainError("Número de partes deve ser um inteiro positivo.");
  if (parts === 1) return [money(total)];
  const base = money(total.div(parts));
  const result: Prisma.Decimal[] = Array.from({ length: parts }, () => base);
  const residual = money(total.minus(base.mul(parts)));
  result[parts - 1] = money(base.plus(residual));
  return result;
}

/**
 * Validates that the sum of payment amounts exactly equals the order total.
 */
export function validatePaymentsSum(payments: { amount: Prisma.Decimal }[], total: Prisma.Decimal): void {
  const sum = payments.reduce((s, p) => s.plus(p.amount), dec(0));
  if (!money(sum).equals(money(total))) {
    throw new DomainError(
      `A soma dos pagamentos (${money(sum).toFixed(2)}) não corresponde ao total do pedido (${money(total).toFixed(2)}).`
    );
  }
}

/**
 * Returns the change amount for a CASH payment.
 * Throws if receivedAmount < amount.
 */
export function calculateChange(amount: Prisma.Decimal, receivedAmount: Prisma.Decimal): Prisma.Decimal {
  const change = money(receivedAmount.minus(amount));
  if (change.lt(0)) throw new DomainError("O valor recebido é menor que o valor do pagamento em dinheiro.");
  return change;
}
