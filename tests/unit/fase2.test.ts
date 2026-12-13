import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import type { Actor } from "@/shared/types/actor";
import { getPublicMenuBySlug, updatePublicMenuSettings } from "@/modules/menu-public/menu-public.service";
import { saveRecipeIngredient, removeRecipeIngredient } from "@/modules/menu-public/recipe.service";
import { payOrder } from "@/modules/pdv/payment.service";
import { getOperationalReport, parseRange } from "@/modules/reports/reports.service";

// ---------------------------------------------------------------------------
// Persistence mocks
// ---------------------------------------------------------------------------
const db = vi.hoisted(() => ({
  transaction: vi.fn(),
  audit: vi.fn(),
  findOrg: vi.fn(),
  updateOrg: vi.fn(),
  findMenuItem: vi.fn(),
  findProduct: vi.fn(),
  upsertIngredient: vi.fn(),
  deleteManyIngredient: vi.fn(),
  findOrder: vi.fn(),
  findSession: vi.fn(),
  createPayment: vi.fn(),
  updateOrder: vi.fn(),
  updateSession: vi.fn(),
  countUnpaidOrders: vi.fn(),
  createFinancialEntry: vi.fn(),
  salesCategory: vi.fn(),
  findIngredients: vi.fn(),
  createMovement: vi.fn(),
  updateProduct: vi.fn(),
  updateTable: vi.fn(),
  groupByOrderItem: vi.fn(),
  groupByOrder: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock("@/shared/lib/auth", async () => await import("@/shared/lib/permissions"));
vi.mock("@/shared/lib/prisma", () => ({
  prisma: {
    organization: { findFirst: db.findOrg, update: db.updateOrg, findUniqueOrThrow: db.findOrg },
    menuItem: { findFirst: db.findMenuItem },
    product: { findFirst: db.findProduct, update: db.updateProduct },
    menuItemIngredient: {
      upsert: db.upsertIngredient,
      deleteMany: db.deleteManyIngredient,
      findMany: db.findIngredients,
    },
    order: { groupBy: db.groupByOrder },
    orderItem: { groupBy: db.groupByOrderItem },
    stockMovement: { create: db.createMovement },
    $queryRaw: db.queryRaw,
  },
  transaction: db.transaction,
}));
vi.mock("@/shared/lib/audit", () => ({ audit: db.audit }));
vi.mock("@/modules/finance/repositories/financial-entry.repository", () => ({
  financeRepository: { salesCategory: db.salesCategory, create: db.createFinancialEntry },
}));

const adminActor: Actor = { userId: "u1", organizationId: "org-1", role: "ADMIN" };
const operatorActor: Actor = { userId: "u1", organizationId: "org-1", role: "OPERATOR" };

function makeOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: "order-1", organizationId: "org-1", number: 1, status: "SENT_TO_KITCHEN",
    paymentStatus: "PENDING", paidAt: null, stockDeductedAt: null,
    total: new Prisma.Decimal("50.00"), tableId: null,
    payments: [],
    items: [{ menuItemId: "mi-1", quantity: 2 }],
    ...overrides,
  };
}

function makeSession(overrides: Record<string, unknown> = {}) {
  return {
    id: "sess-1", organizationId: "org-1", status: "OPEN",
    expectedBalance: new Prisma.Decimal("0.00"),
    ...overrides,
  };
}

function makeTx() {
  return {
    order: { findFirst: db.findOrder, updateMany: db.updateOrder, update: db.updateOrder, count: db.countUnpaidOrders },
    cashSession: { findFirst: db.findSession, update: db.updateSession },
    orderPayment: { create: db.createPayment },
    diningTable: { updateMany: db.updateTable },
    menuItemIngredient: { findMany: db.findIngredients },
    stockMovement: { create: db.createMovement },
    product: { update: db.updateProduct },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  db.transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(makeTx()));
  db.audit.mockResolvedValue(undefined);
  db.salesCategory.mockResolvedValue({ id: "cat-1", organizationId: "org-1" });
  db.createFinancialEntry.mockResolvedValue({});
  db.findIngredients.mockResolvedValue([]);
});

// ---------------------------------------------------------------------------
// Cardápio público — anti-enumeração 404
// ---------------------------------------------------------------------------
describe("getPublicMenuBySlug — anti-enumeração", () => {
  it("retorna 404 genérico quando org não encontrada (slug inexistente)", async () => {
    db.findOrg.mockResolvedValue(null);
    await expect(getPublicMenuBySlug("slug-nao-existe")).rejects.toMatchObject({ status: 404 });
  });

  it("retorna 404 genérico quando publicMenuEnabled = false (mesmo slug válido)", async () => {
    db.findOrg.mockResolvedValue(null); // findFirst with publicMenuEnabled=true returns null
    await expect(getPublicMenuBySlug("meu-restaurante")).rejects.toMatchObject({ status: 404 });
  });

  it("retorna 404 para slug com formato inválido (< 3 chars)", async () => {
    await expect(getPublicMenuBySlug("ab")).rejects.toMatchObject({ status: 404 });
  });

  it("retorna cardápio quando org existe e publicMenuEnabled = true", async () => {
    db.findOrg.mockResolvedValue({
      name: "Restaurante X",
      slug: "restaurante-x",
      menuItems: [
        { id: "mi-1", name: "Prato A", description: null, category: "Pratos", price: new Prisma.Decimal("29.90"), active: true },
      ],
    });
    const result = await getPublicMenuBySlug("restaurante-x");
    expect(result.restaurantName).toBe("Restaurante X");
    expect(result.slug).toBe("restaurante-x");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].price).toBe("29.90");
    // Should NOT contain organizationId or any cost/stock fields
    expect("organizationId" in result).toBe(false);
    expect("averageCost" in (result.items[0] ?? {})).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// updatePublicMenuSettings — validações
// ---------------------------------------------------------------------------
describe("updatePublicMenuSettings", () => {
  it("rejeita OPERATOR (não ADMIN/OWNER)", async () => {
    await expect(updatePublicMenuSettings(operatorActor, { slug: "abc", publicMenuEnabled: true }))
      .rejects.toMatchObject({ status: 403 });
  });

  it("rejeita slug com caracteres inválidos", async () => {
    await expect(updatePublicMenuSettings(adminActor, { slug: "Slug Inválido!", publicMenuEnabled: false }))
      .rejects.toThrow();
  });

  it("rejeita ativar publicMenuEnabled sem slug válido (slug com menos de 3 chars)", async () => {
    await expect(updatePublicMenuSettings(adminActor, { slug: "ab", publicMenuEnabled: true }))
      .rejects.toThrow();
  });

  it("aceita slug válido e persiste", async () => {
    db.findOrg.mockResolvedValue(null); // no slug conflict
    db.updateOrg.mockResolvedValue({});
    const result = await updatePublicMenuSettings(adminActor, { slug: "meu-restaurante", publicMenuEnabled: true });
    expect(result.slug).toBe("meu-restaurante");
    expect(result.publicMenuEnabled).toBe(true);
    expect(db.audit).toHaveBeenCalledWith(expect.anything(), adminActor, "PUBLIC_MENU_SETTINGS_UPDATED", "Organization", "org-1", expect.any(Object));
  });
});

// ---------------------------------------------------------------------------
// Ficha Técnica — CRUD ingredientes
// ---------------------------------------------------------------------------
describe("saveRecipeIngredient", () => {
  it("rejeita VIEWER (não BUYER/ADMIN/OWNER)", async () => {
    await expect(saveRecipeIngredient({ ...adminActor, role: "VIEWER" }, {}))
      .rejects.toMatchObject({ status: 403 });
  });

  it("rejeita quando menuItem não pertence à organização", async () => {
    db.findMenuItem.mockResolvedValue(null);
    await expect(saveRecipeIngredient(adminActor, { menuItemId: "mi-x", productId: "p-1", quantity: "1.0" }))
      .rejects.toMatchObject({ status: 404 });
  });

  it("rejeita quando produto não encontrado", async () => {
    db.findMenuItem.mockResolvedValue({ id: "mi-1" });
    db.findProduct.mockResolvedValue(null);
    await expect(saveRecipeIngredient(adminActor, { menuItemId: "mi-1", productId: "p-x", quantity: "1.0" }))
      .rejects.toMatchObject({ status: 404 });
  });

  it("cria ingrediente com unit = product.unit (sem conversão)", async () => {
    db.findMenuItem.mockResolvedValue({ id: "mi-1" });
    db.findProduct.mockResolvedValue({ id: "p-1", unit: "KG" });
    db.upsertIngredient.mockResolvedValue({ id: "ing-1", unit: "KG", quantity: new Prisma.Decimal("0.3") });
    const result = await saveRecipeIngredient(adminActor, { menuItemId: "mi-1", productId: "p-1", quantity: "0.3" });
    expect(db.upsertIngredient).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ unit: "KG", quantity: "0.3" }),
    }));
    expect(result.unit).toBe("KG");
  });

  it("rejeita quantity zero ou negativa", async () => {
    await expect(saveRecipeIngredient(adminActor, { menuItemId: "mi-1", productId: "p-1", quantity: "0" }))
      .rejects.toThrow();
    await expect(saveRecipeIngredient(adminActor, { menuItemId: "mi-1", productId: "p-1", quantity: "-1" }))
      .rejects.toThrow();
  });
});

describe("removeRecipeIngredient", () => {
  it("retorna 404 quando ingrediente não existe", async () => {
    db.deleteManyIngredient.mockResolvedValue({ count: 0 });
    await expect(removeRecipeIngredient(adminActor, { menuItemId: "mi-1", productId: "p-1" }))
      .rejects.toMatchObject({ status: 404 });
  });

  it("remove ingrediente existente", async () => {
    db.deleteManyIngredient.mockResolvedValue({ count: 1 });
    const result = await removeRecipeIngredient(adminActor, { menuItemId: "mi-1", productId: "p-1" });
    expect(result.deleted).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Baixa automática de estoque em payOrder
// ---------------------------------------------------------------------------
describe("payOrder — baixa automática de estoque", () => {
  it("deduz estoque atomicamente quando há ingredientes na ficha técnica", async () => {
    db.findOrder.mockResolvedValue(makeOrder());
    db.findSession.mockResolvedValue(makeSession());
    db.createPayment.mockResolvedValue({ id: "pay-1" });
    db.updateOrder.mockResolvedValue({});
    db.updateSession.mockResolvedValue({});
    db.countUnpaidOrders.mockResolvedValue(0);
    db.findIngredients.mockResolvedValue([
      {
        menuItemId: "mi-1",
        productId: "p-1",
        quantity: new Prisma.Decimal("0.5"),
        unit: "KG",
        product: { id: "p-1", name: "Frango", currentStock: new Prisma.Decimal("10.0") },
      },
    ]);
    db.createMovement.mockResolvedValue({});
    db.updateProduct.mockResolvedValue({});

    await payOrder(operatorActor, {
      orderId: "order-1", cashSessionId: "sess-1",
      payments: [{ method: "PIX", amount: "50.00" }],
    });

    // 2 quantities of mi-1 × 0.5 kg each = 1.0 kg deducted
    expect(db.createMovement).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        type: "CONSUMPTION",
        direction: "OUT",
        referenceType: "ORDER_SALE",
        referenceId: "order-1",
      }),
    }));
    expect(db.updateProduct).toHaveBeenCalled();
  });

  it("é idempotente: não baixa estoque novamente se stockDeductedAt já preenchido", async () => {
    db.findOrder.mockResolvedValue(makeOrder({ stockDeductedAt: new Date(), paymentStatus: "PAID", paidAt: new Date() }));
    await payOrder(operatorActor, {
      orderId: "order-1", cashSessionId: "sess-1",
      payments: [{ method: "PIX", amount: "50.00" }],
    });
    expect(db.createMovement).not.toHaveBeenCalled();
  });

  it("R9: grava AuditLog quando saldo fica negativo após deducção", async () => {
    db.findOrder.mockResolvedValue(makeOrder());
    db.findSession.mockResolvedValue(makeSession());
    db.createPayment.mockResolvedValue({ id: "pay-1" });
    db.updateOrder.mockResolvedValue({});
    db.updateSession.mockResolvedValue({});
    db.countUnpaidOrders.mockResolvedValue(0);
    db.findIngredients.mockResolvedValue([
      {
        menuItemId: "mi-1",
        productId: "p-2",
        quantity: new Prisma.Decimal("3.0"),
        unit: "KG",
        product: { id: "p-2", name: "Carne", currentStock: new Prisma.Decimal("1.0") },
      },
    ]);
    db.createMovement.mockResolvedValue({});
    db.updateProduct.mockResolvedValue({});

    await payOrder(operatorActor, {
      orderId: "order-1", cashSessionId: "sess-1",
      payments: [{ method: "PIX", amount: "50.00" }],
    });

    // 2 qty × 3.0 kg = 6.0 consumed, stock was 1.0 → -5.0
    expect(db.audit).toHaveBeenCalledWith(
      expect.anything(), operatorActor, "STOCK_NEGATIVE_AFTER_SALE", "Product", "p-2",
      expect.objectContaining({ productName: "Carne", orderId: "order-1" })
    );
  });
});

// ---------------------------------------------------------------------------
// Relatórios Operacionais
// ---------------------------------------------------------------------------
describe("getOperationalReport", () => {
  it("bloqueia KITCHEN", async () => {
    await expect(getOperationalReport({ ...adminActor, role: "KITCHEN" }, null, null))
      .rejects.toMatchObject({ status: 403 });
  });

  it("retorna topItems, peakHours e channelVolume para OPERATOR", async () => {
    db.groupByOrderItem.mockResolvedValue([
      { menuItemId: "mi-1", name: "Prato A", _sum: { quantity: 10, totalPrice: new Prisma.Decimal("299.00") } },
    ]);
    db.queryRaw.mockResolvedValue([
      { hour: 12, ordersCount: BigInt(5), totalRevenue: "150.00" },
    ]);
    db.groupByOrder.mockResolvedValue([
      { type: "TABLE", _count: { _all: 3 }, _sum: { total: new Prisma.Decimal("90.00") } },
    ]);

    const result = await getOperationalReport(operatorActor, null, null);
    expect(result.topItems).toHaveLength(1);
    expect(result.topItems[0].name).toBe("Prato A");
    expect(result.peakHours[0].hour).toBe(12);
    expect(result.channelVolume[0].channel).toBe("TABLE");
  });

  it("isolamento de organizationId: groupBy filtra pela org da sessão", async () => {
    db.groupByOrderItem.mockResolvedValue([]);
    db.queryRaw.mockResolvedValue([]);
    db.groupByOrder.mockResolvedValue([]);
    await getOperationalReport(operatorActor, "2026-01-01", "2026-01-31");
    expect(db.groupByOrderItem).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ organizationId: "org-1" }),
    }));
    expect(db.groupByOrder).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ organizationId: "org-1" }),
    }));
  });
});

// ---------------------------------------------------------------------------
// parseRange — fuso America/Sao_Paulo (F3a ajuste 3)
// ---------------------------------------------------------------------------
describe("parseRange — fuso America/Sao_Paulo", () => {
  it("interpreta '2026-12-13' a '2026-12-13' como UTC 03:00 → 02:59:59.999 do dia seguinte", () => {
    const { fromDate, toDate } = parseRange("2026-12-13", "2026-12-13");
    // from: 2026-12-13T00:00:00 BRT = 2026-12-13T03:00:00.000Z
    expect(fromDate.toISOString()).toBe("2026-12-13T03:00:00.000Z");
    // to:   2026-12-13T23:59:59.999 BRT = 2026-12-14T02:59:59.999Z
    expect(toDate.toISOString()).toBe("2026-12-14T02:59:59.999Z");
  });

  it("cobre vendas realizadas às 22h BRT (01:00Z do dia seguinte)", () => {
    const { fromDate, toDate } = parseRange("2026-12-13", "2026-12-13");
    // 22:00 BRT = 2026-12-14T01:00:00.000Z — deve estar dentro do range
    const sale22hBRT = new Date("2026-12-14T01:00:00.000Z");
    expect(sale22hBRT >= fromDate && sale22hBRT <= toDate).toBe(true);
  });

  it("não cobre vendas de 2026-12-14 às 00:00 BRT (03:00Z)", () => {
    const { toDate } = parseRange("2026-12-13", "2026-12-13");
    // 00:00 BRT do dia 14 = 2026-12-14T03:00:00.000Z — deve estar fora do range
    const nextDay = new Date("2026-12-14T03:00:00.000Z");
    expect(nextDay > toDate).toBe(true);
  });
});
