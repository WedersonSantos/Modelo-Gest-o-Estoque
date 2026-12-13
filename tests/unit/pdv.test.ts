import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import type { Actor } from "@/shared/types/actor";
import { splitEvenly, validatePaymentsSum, calculateChange } from "@/modules/pdv/pdv.rules";
import { payOrder } from "@/modules/pdv/payment.service";
import { openCashSession, closeCashSession } from "@/modules/pdv/cash-session.service";
import { saveTable, updateTableStatus } from "@/modules/pdv/table.service";
import { dec, money } from "@/shared/lib/money";

// ---------------------------------------------------------------------------
// Persistence mocks
// ---------------------------------------------------------------------------
const db = vi.hoisted(() => ({
  transaction: vi.fn(),
  audit: vi.fn(),
  findOrder: vi.fn(),
  findSession: vi.fn(),
  findOpenSession: vi.fn(),
  createPayment: vi.fn(),
  updateOrder: vi.fn(),
  updateSession: vi.fn(),
  countUnpaidOrders: vi.fn(),
  createFinancialEntry: vi.fn(),
  salesCategory: vi.fn(),
  countOtherOpen: vi.fn(),
  updateTable: vi.fn(),
  findTable: vi.fn(),
  createTable: vi.fn(),
}));

vi.mock("@/shared/lib/auth", async () => await import("@/shared/lib/permissions"));
vi.mock("@/shared/lib/prisma", () => ({ prisma: {}, transaction: db.transaction }));
vi.mock("@/shared/lib/audit", () => ({ audit: db.audit }));

vi.mock("@/modules/finance/repositories/financial-entry.repository", () => ({
  financeRepository: {
    salesCategory: db.salesCategory,
    create: db.createFinancialEntry,
  },
}));

const actor: Actor = { userId: "user-1", organizationId: "org-1", role: "OPERATOR" };
const adminActor: Actor = { userId: "user-1", organizationId: "org-1", role: "ADMIN" };

function makeOrder(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "order-1",
    organizationId: "org-1",
    number: 42,
    status: "SENT_TO_KITCHEN",
    paymentStatus: "PENDING",
    paidAt: null,
    stockDeductedAt: null,
    total: new Prisma.Decimal("100.00"),
    tableId: null,
    payments: [],
    items: [],
    ...overrides,
  };
}

function makeSession(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "session-1",
    organizationId: "org-1",
    status: "OPEN",
    expectedBalance: new Prisma.Decimal("0.00"),
    openingBalance: new Prisma.Decimal("50.00"),
    notes: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  db.transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(makeTx()));
  db.audit.mockResolvedValue(undefined);
  db.salesCategory.mockResolvedValue({ id: "cat-sales", organizationId: "org-1" });
  db.createFinancialEntry.mockResolvedValue({});
});

function makeTx() {
  return {
    order: { findFirst: db.findOrder, updateMany: db.updateOrder, update: db.updateOrder, count: db.countUnpaidOrders },
    cashSession: { findFirst: db.findSession, update: db.updateSession, create: vi.fn().mockResolvedValue(makeSession()) },
    orderPayment: { create: db.createPayment },
    diningTable: { findFirst: db.findTable, update: db.updateTable, create: db.createTable, updateMany: db.updateTable },
    menuItemIngredient: { findMany: vi.fn().mockResolvedValue([]) },
    stockMovement: { create: vi.fn().mockResolvedValue({}) },
    product: { update: vi.fn().mockResolvedValue({}) },
  };
}

// ---------------------------------------------------------------------------
// Pure rules
// ---------------------------------------------------------------------------
describe("splitEvenly — R4", () => {
  it("distribui igualmente sem resíduo", () => {
    const parts = splitEvenly(new Prisma.Decimal("100.00"), 2);
    expect(parts).toHaveLength(2);
    expect(parts[0].toString()).toBe("50");
    expect(parts[1].toString()).toBe("50");
    expect(parts.reduce((s, p) => s.plus(p), dec(0)).toString()).toBe("100");
  });

  it("coloca o centavo residual na última parcela — 100/3", () => {
    const parts = splitEvenly(new Prisma.Decimal("100.00"), 3);
    expect(parts[0].toString()).toBe("33.33");
    expect(parts[1].toString()).toBe("33.33");
    expect(parts[2].toString()).toBe("33.34");
    const sum = parts.reduce((s, p) => s.plus(p), dec(0));
    expect(money(sum).toFixed(2)).toBe("100.00");
  });

  it("retorna o próprio total para 1 parte", () => {
    const parts = splitEvenly(new Prisma.Decimal("77.77"), 1);
    expect(parts).toHaveLength(1);
    expect(parts[0].toString()).toBe("77.77");
  });

  it("lança erro para partes inválidas", () => {
    expect(() => splitEvenly(new Prisma.Decimal("10.00"), 0)).toThrow();
    expect(() => splitEvenly(new Prisma.Decimal("10.00"), -1)).toThrow();
  });

  it("garante soma exata para vários cenários com resíduo", () => {
    for (const [total, parts] of [["10.00", 3], ["1.00", 7], ["0.10", 3]] as [string, number][]) {
      const result = splitEvenly(new Prisma.Decimal(total), parts);
      const sum = result.reduce((s, p) => s.plus(p), dec(0));
      expect(money(sum).toFixed(2)).toBe(money(total).toFixed(2));
    }
  });
});

describe("validatePaymentsSum", () => {
  it("aceita soma exata", () => {
    expect(() => validatePaymentsSum(
      [{ amount: money("60.00") }, { amount: money("40.00") }],
      new Prisma.Decimal("100.00")
    )).not.toThrow();
  });

  it("rejeita soma diferente do total", () => {
    expect(() => validatePaymentsSum(
      [{ amount: money("60.00") }, { amount: money("39.99") }],
      new Prisma.Decimal("100.00")
    )).toThrow();
    expect(() => validatePaymentsSum(
      [{ amount: money("100.01") }],
      new Prisma.Decimal("100.00")
    )).toThrow();
  });
});

describe("calculateChange — troco", () => {
  it("calcula troco corretamente", () => {
    expect(calculateChange(money("50.00"), money("100.00")).toString()).toBe("50");
    expect(calculateChange(money("33.50"), money("50.00")).toString()).toBe("16.5");
  });

  it("troco zero quando recebido == valor", () => {
    expect(calculateChange(money("42.00"), money("42.00")).toString()).toBe("0");
  });

  it("lança erro se recebido < valor", () => {
    expect(() => calculateChange(money("100.00"), money("99.99"))).toThrow();
  });
});

// ---------------------------------------------------------------------------
// payOrder — R3 idempotência
// ---------------------------------------------------------------------------
describe("payOrder — R3 idempotência", () => {
  it("retorna pagamentos existentes sem duplicar quando pedido já está pago", async () => {
    const existingPayments = [{ id: "pay-1", method: "PIX", amount: new Prisma.Decimal("100.00") }];
    db.findOrder.mockResolvedValue(makeOrder({ paymentStatus: "PAID", paidAt: new Date(), payments: existingPayments }));
    const result = await payOrder(actor, { orderId: "order-1", cashSessionId: "session-1", payments: [{ method: "PIX", amount: "100.00" }] });
    expect(result.idempotent).toBe(true);
    expect(result.payments).toEqual(existingPayments);
    expect(db.createPayment).not.toHaveBeenCalled();
    expect(db.createFinancialEntry).not.toHaveBeenCalled();
  });

  it("retorna idempotente quando paidAt não nulo mesmo com paymentStatus PENDING", async () => {
    db.findOrder.mockResolvedValue(makeOrder({ paidAt: new Date(), payments: [] }));
    const result = await payOrder(actor, { orderId: "order-1", cashSessionId: "session-1", payments: [{ method: "PIX", amount: "100.00" }] });
    expect(result.idempotent).toBe(true);
  });
});

describe("payOrder — validações", () => {
  it("rejeita pedido cancelado", async () => {
    db.findOrder.mockResolvedValue(makeOrder({ status: "CANCELED" }));
    await expect(payOrder(actor, { orderId: "order-1", cashSessionId: "s", payments: [{ method: "PIX", amount: "100.00" }] }))
      .rejects.toMatchObject({ status: 409 });
  });

  it("rejeita pedido em rascunho", async () => {
    db.findOrder.mockResolvedValue(makeOrder({ status: "DRAFT" }));
    await expect(payOrder(actor, { orderId: "order-1", cashSessionId: "s", payments: [{ method: "PIX", amount: "100.00" }] }))
      .rejects.toMatchObject({ status: 409 });
  });

  it("rejeita sessão de caixa fechada", async () => {
    db.findOrder.mockResolvedValue(makeOrder());
    db.findSession.mockResolvedValue(makeSession({ status: "CLOSED" }));
    await expect(payOrder(actor, { orderId: "order-1", cashSessionId: "s", payments: [{ method: "PIX", amount: "100.00" }] }))
      .rejects.toMatchObject({ status: 409 });
  });

  it("rejeita quando soma dos pagamentos != total do pedido", async () => {
    db.findOrder.mockResolvedValue(makeOrder());
    db.findSession.mockResolvedValue(makeSession());
    await expect(payOrder(actor, { orderId: "order-1", cashSessionId: "s", payments: [{ method: "PIX", amount: "99.00" }] }))
      .rejects.toThrow();
  });

  it("cria pagamento, atualiza pedido e caixa e grava entrada financeira", async () => {
    db.findOrder.mockResolvedValue(makeOrder());
    db.findSession.mockResolvedValue(makeSession());
    db.createPayment.mockResolvedValue({ id: "pay-new" });
    db.updateOrder.mockResolvedValue({});
    db.updateSession.mockResolvedValue({});
    db.countUnpaidOrders.mockResolvedValue(0);
    const result = await payOrder(actor, {
      orderId: "order-1",
      cashSessionId: "session-1",
      payments: [{ method: "PIX", amount: "100.00" }],
    });
    expect(result.idempotent).toBe(false);
    expect(db.createPayment).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ organizationId: "org-1", method: "PIX", amount: money("100.00") }),
    }));
    expect(db.updateOrder).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ paymentStatus: "PAID" }),
    }));
    expect(db.createFinancialEntry).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      type: "INCOME", referenceType: "ORDER", referenceId: "order-1",
    }));
    expect(db.audit).toHaveBeenCalledWith(expect.anything(), actor, "ORDER_PAID", "Order", "order-1", expect.any(Object));
  });
});

// ---------------------------------------------------------------------------
// closeCashSession — R2 bloqueio com pedidos abertos
// ---------------------------------------------------------------------------
describe("closeCashSession — R2", () => {
  it("bloqueia fechamento quando há pedidos não pagos", async () => {
    db.findSession.mockResolvedValue(makeSession());
    db.countUnpaidOrders.mockResolvedValue(2);
    await expect(closeCashSession(adminActor, { closingBalance: "100.00" }))
      .rejects.toMatchObject({ status: 409, message: expect.stringContaining("2") });
    expect(db.updateSession).not.toHaveBeenCalled();
  });

  it("fecha o caixa quando não há pedidos abertos", async () => {
    db.findSession.mockResolvedValue(makeSession());
    db.countUnpaidOrders.mockResolvedValue(0);
    db.updateSession.mockResolvedValue({ ...makeSession(), status: "CLOSED" });
    const result = await closeCashSession(adminActor, { closingBalance: "150.00" });
    expect(result.status).toBe("CLOSED");
    expect(db.audit).toHaveBeenCalledWith(expect.anything(), adminActor, "CASH_SESSION_CLOSED", "CashSession", "session-1", expect.any(Object));
  });

  it("retorna 404 se não há caixa aberto", async () => {
    db.findSession.mockResolvedValue(null);
    await expect(closeCashSession(adminActor, { closingBalance: "0" }))
      .rejects.toMatchObject({ status: 404 });
  });
});

describe("openCashSession", () => {
  it("bloqueia abertura de segundo caixa", async () => {
    const tx = makeTx();
    tx.cashSession.findFirst = vi.fn().mockResolvedValue(makeSession());
    db.transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(tx));
    await expect(openCashSession(adminActor, { openingBalance: "0" }))
      .rejects.toMatchObject({ status: 409 });
  });

  it("cria sessão quando não há caixa aberto", async () => {
    const tx = makeTx();
    tx.cashSession.findFirst = vi.fn().mockResolvedValue(null);
    tx.cashSession.create = vi.fn().mockResolvedValue(makeSession());
    db.transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(tx));
    await expect(openCashSession(adminActor, { openingBalance: "50.00" })).resolves.toBeDefined();
    expect(db.audit).toHaveBeenCalledWith(expect.anything(), adminActor, "CASH_SESSION_OPENED", "CashSession", expect.any(String), expect.any(Object));
  });

  it("inicializa expectedBalance com openingBalance quando openingBalance > 0 — S4a", async () => {
    const tx = makeTx();
    tx.cashSession.findFirst = vi.fn().mockResolvedValue(null);
    const createMock = vi.fn().mockResolvedValue(makeSession({ expectedBalance: new Prisma.Decimal("75.00"), openingBalance: new Prisma.Decimal("75.00") }));
    tx.cashSession.create = createMock;
    db.transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(tx));
    await openCashSession(adminActor, { openingBalance: "75.00" });
    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ expectedBalance: money("75.00") }),
    }));
  });
});

// ---------------------------------------------------------------------------
// RBAC — R7
// ---------------------------------------------------------------------------
describe("RBAC — R7", () => {
  it("VIEWER não pode pagar pedidos", async () => {
    await expect(payOrder({ ...actor, role: "VIEWER" }, {}))
      .rejects.toMatchObject({ status: 403 });
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("KITCHEN não pode pagar pedidos", async () => {
    await expect(payOrder({ ...actor, role: "KITCHEN" }, {}))
      .rejects.toMatchObject({ status: 403 });
  });

  it("BUYER não pode abrir caixa", async () => {
    await expect(openCashSession({ ...actor, role: "BUYER" }, {}))
      .rejects.toMatchObject({ status: 403 });
  });

  it("OPERATOR não pode abrir caixa", async () => {
    await expect(openCashSession({ ...actor, role: "OPERATOR" }, {}))
      .rejects.toMatchObject({ status: 403 });
  });

  it("OPERATOR não pode fechar caixa", async () => {
    await expect(closeCashSession({ ...actor, role: "OPERATOR" }, {}))
      .rejects.toMatchObject({ status: 403 });
  });

  it("VIEWER não pode criar mesa", async () => {
    await expect(saveTable({ ...actor, role: "VIEWER" }, { number: 1 }))
      .rejects.toMatchObject({ status: 403 });
  });
});

// ---------------------------------------------------------------------------
// organizationId isolation — R7
// ---------------------------------------------------------------------------
describe("organizationId isolation — R7", () => {
  it("payOrder não encontra pedido de outra organização", async () => {
    db.findOrder.mockResolvedValue(null);
    await expect(payOrder(actor, { orderId: "foreign-order", cashSessionId: "s", payments: [{ method: "PIX", amount: "10.00" }] }))
      .rejects.toMatchObject({ status: 404 });
    expect(db.findOrder).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ organizationId: "org-1" }),
    }));
  });

  it("closeCashSession não fecha sessão de outra organização", async () => {
    db.findSession.mockResolvedValue(null);
    await expect(closeCashSession(adminActor, { closingBalance: "0" }))
      .rejects.toMatchObject({ status: 404 });
    expect(db.findSession).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ organizationId: "org-1" }),
    }));
  });
});

// ---------------------------------------------------------------------------
// updateTableStatus
// ---------------------------------------------------------------------------
describe("updateTableStatus", () => {
  it("retorna 404 para mesa de outra organização", async () => {
    db.findTable.mockResolvedValue(null);
    await expect(updateTableStatus(actor, { id: "table-x", status: "RESERVED" }))
      .rejects.toMatchObject({ status: 404 });
    expect(db.updateTable).not.toHaveBeenCalled();
  });

  it("atualiza status e grava auditoria", async () => {
    db.findTable.mockResolvedValue({ id: "table-1", organizationId: "org-1" });
    db.updateTable.mockResolvedValue({ id: "table-1", status: "RESERVED" });
    await updateTableStatus(actor, { id: "table-1", status: "RESERVED" });
    expect(db.updateTable).toHaveBeenCalled();
    expect(db.audit).toHaveBeenCalledWith(expect.anything(), actor, "TABLE_STATUS_CHANGED", "DiningTable", "table-1", expect.any(Object));
  });
});
