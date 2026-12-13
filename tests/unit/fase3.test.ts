import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { createHmac, randomBytes } from "node:crypto";
import type { Actor } from "@/shared/types/actor";
import { validateCpfDigits, saveFiscalConfig, issueFiscalEmission, cancelFiscalEmission } from "@/modules/fiscal-emission/fiscal-emission.service";
import { processDeliveryWebhook, transitionDeliveryStatus } from "@/modules/delivery/delivery.service";
import { createOrder } from "@/modules/orders/order.service";

// ---------------------------------------------------------------------------
// Persistence mocks
// ---------------------------------------------------------------------------
const db = vi.hoisted(() => ({
  transaction: vi.fn(),
  audit: vi.fn(),
  findOrder: vi.fn(),
  findTable: vi.fn(),
  updateOrg: vi.fn(),
  createOrder: vi.fn(),
  createManyOrderItem: vi.fn(),
  findManyOrderItem: vi.fn(),
  updateManyDiningTable: vi.fn(),
  findCustomer: vi.fn(),
  findManyMenuItem: vi.fn(),
  findFiscalConfig: vi.fn(),
  upsertFiscalConfig: vi.fn(),
  updateFiscalConfig: vi.fn(),
  findFiscalEmission: vi.fn(),
  createFiscalEmission: vi.fn(),
  updateFiscalEmission: vi.fn(),
  findIntegration: vi.fn(),
  findOrderDelivery: vi.fn(),
  updateOrder: vi.fn(),
  findUser: vi.fn(),
}));

vi.mock("@/shared/lib/auth", async () => await import("@/shared/lib/permissions"));
vi.mock("@/shared/lib/prisma", () => ({
  prisma: {
    fiscalConfig: { upsert: db.upsertFiscalConfig, findUnique: db.findFiscalConfig, update: db.updateFiscalConfig },
    fiscalEmission: { findFirst: db.findFiscalEmission, create: db.createFiscalEmission, update: db.updateFiscalEmission },
    deliveryIntegration: { findFirst: db.findIntegration },
    order: { findFirst: db.findOrderDelivery, update: db.updateOrder },
    employee: { findFirst: vi.fn().mockResolvedValue(null) },
    auditLog: { create: db.audit },
  },
  transaction: db.transaction,
}));
vi.mock("@/shared/lib/audit", () => ({ audit: db.audit }));
vi.mock("@/shared/lib/crypto", () => ({
  encrypt: (v: string) => `enc:${v}`,
  decrypt: (v: string) => v.replace(/^enc:/, ""),
}));

const adminActor: Actor = { userId: "u1", organizationId: "org-1", role: "ADMIN" };
const operatorActor: Actor = { userId: "u1", organizationId: "org-1", role: "OPERATOR" };
const viewerActor: Actor = { userId: "u1", organizationId: "org-1", role: "VIEWER" };

function makeTx() {
  return {
    order: { findFirst: db.findOrder, create: db.createOrder, update: db.updateOrder, updateMany: vi.fn() },
    organization: { update: db.updateOrg },
    orderItem: { createMany: db.createManyOrderItem, findMany: db.findManyOrderItem },
    customer: { findFirst: db.findCustomer, findMany: vi.fn().mockResolvedValue([]) },
    menuItem: { findMany: db.findManyMenuItem, findFirst: vi.fn() },
    diningTable: { findFirst: db.findTable, updateMany: db.updateManyDiningTable },
    menuItemIngredient: { findMany: vi.fn().mockResolvedValue([]) },
    stockMovement: { create: vi.fn().mockResolvedValue({}) },
    product: { update: vi.fn().mockResolvedValue({}) },
    fiscalConfig: { findUnique: db.findFiscalConfig, update: db.updateFiscalConfig },
    fiscalEmission: { findFirst: db.findFiscalEmission, create: db.createFiscalEmission },
    user: { findFirst: db.findUser },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  db.transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(makeTx()));
  db.audit.mockResolvedValue(undefined);
  db.updateOrg.mockResolvedValue({ nextOrderNumber: 1 });
  db.findManyMenuItem.mockResolvedValue([
    { id: "mi-1", name: "Prato A", price: new Prisma.Decimal("30.00"), active: true },
  ]);
  db.findManyOrderItem.mockResolvedValue([]);
  db.createManyOrderItem.mockResolvedValue({ count: 1 });
});

// ---------------------------------------------------------------------------
// Offline sync — idempotência por clientRequestId
// ---------------------------------------------------------------------------
describe("createOrder — offline idempotência (clientRequestId)", () => {
  it("retorna pedido existente sem duplicar quando clientRequestId já visto", async () => {
    const existing = { id: "order-existing", number: 5, status: "DRAFT", items: [] as unknown[], idempotent: true };
    db.findOrder.mockResolvedValue(existing);
    db.createOrder.mockResolvedValue({});

    const result = await createOrder(adminActor, {
      type: "TAKEAWAY",
      clientRequestId: "550e8400-e29b-41d4-a716-446655440000",
      items: [{ menuItemId: "mi-1", quantity: 1 }],
    });

    expect((result as unknown as { idempotent: boolean }).idempotent).toBe(true);
    expect(db.createOrder).not.toHaveBeenCalled();
  });

  it("cria pedido normalmente quando clientRequestId é novo", async () => {
    db.findOrder.mockResolvedValue(null); // no existing
    db.createOrder.mockResolvedValue({ id: "order-new", number: 1, items: [], stockDeductedAt: null, payments: [] });
    db.updateManyDiningTable.mockResolvedValue({});

    const result = await createOrder(adminActor, {
      type: "TAKEAWAY",
      clientRequestId: "550e8400-e29b-41d4-a716-446655440001",
      items: [{ menuItemId: "mi-1", quantity: 1 }],
    });

    expect(db.createOrder).toHaveBeenCalled();
    expect((result as unknown as { idempotent: boolean }).idempotent).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// R3 — Mesa conflict 409 MESA_INDISPONIVEL
// ---------------------------------------------------------------------------
describe("createOrder — R3 conflito de mesa MESA_INDISPONIVEL", () => {
  it("lança 409 com code=MESA_INDISPONIVEL quando mesa não existe", async () => {
    db.findOrder.mockResolvedValue(null);
    db.findTable.mockResolvedValue(null);

    await expect(
      createOrder(adminActor, {
        type: "TABLE",
        tableId: "tbl-x",
        tableName: "Mesa 1",
        items: [{ menuItemId: "mi-1", quantity: 1 }],
      })
    ).rejects.toMatchObject({ status: 409, message: expect.stringContaining("MESA_INDISPONIVEL") });
  });

  it("lança 409 com code=MESA_INDISPONIVEL e currentStatus=RESERVED para mesa reservada", async () => {
    db.findOrder.mockResolvedValue(null);
    db.findTable.mockResolvedValue({ id: "tbl-1", status: "RESERVED", organizationId: "org-1" });

    try {
      await createOrder(adminActor, {
        type: "TABLE",
        tableId: "tbl-1",
        tableName: "Mesa 1",
        items: [{ menuItemId: "mi-1", quantity: 1 }],
      });
      expect.fail("should have thrown");
    } catch (err) {
      const e = err as { status: number; message: string };
      expect(e.status).toBe(409);
      const parsed = JSON.parse(e.message);
      expect(parsed.code).toBe("MESA_INDISPONIVEL");
      expect(parsed.currentStatus).toBe("RESERVED");
      expect(parsed.tableId).toBe("tbl-1");
    }
  });
});

// ---------------------------------------------------------------------------
// Fiscal — validação CNPJ/CPF
// ---------------------------------------------------------------------------
describe("CPF validation", () => {
  it("aceita CPF válido", () => expect(validateCpfDigits("11144477735")).toBe(true));
  it("rejeita CPF com dígitos repetidos", () => expect(validateCpfDigits("11111111111")).toBe(false));
  it("rejeita CPF com dígito verificador errado", () => expect(validateCpfDigits("11144477730")).toBe(false));
});

describe("saveFiscalConfig — validação CNPJ", () => {
  it("rejeita CNPJ com dígitos verificadores inválidos", async () => {
    await expect(saveFiscalConfig(adminActor, {
      cnpj: "11222333000100", // wrong check digits
      regimeTributario: "SIMPLES_NACIONAL",
    })).rejects.toMatchObject({ status: 400 });
  });

  it("rejeita CNPJ com menos de 14 dígitos", async () => {
    await expect(saveFiscalConfig(adminActor, {
      cnpj: "1234567890123",
      regimeTributario: "SIMPLES_NACIONAL",
    })).rejects.toThrow();
  });

  it("rejeita RBAC VIEWER", async () => {
    await expect(saveFiscalConfig(viewerActor, { cnpj: "11222333000181", regimeTributario: "MEI" }))
      .rejects.toMatchObject({ status: 403 });
  });
});

// ---------------------------------------------------------------------------
// Fiscal — emissão simulada
// ---------------------------------------------------------------------------
describe("issueFiscalEmission", () => {
  function makeOrder() {
    return {
      id: "order-1", organizationId: "org-1", paymentStatus: "PAID",
      total: new Prisma.Decimal("50.00"),
      items: [{ id: "oi-1", name: "Prato A", quantity: 2, unitPrice: new Prisma.Decimal("25.00"), totalPrice: new Prisma.Decimal("50.00") }],
      payments: [{ method: "PIX", amount: new Prisma.Decimal("50.00") }],
    };
  }

  function makeFiscalConfig() {
    return {
      id: "fc-1", organizationId: "org-1", cnpj: "11222333000181",
      environment: "HOMOLOGATION", provider: "SIMULATED",
      nfceSeries: 1, nextNfceNumber: 2,
      nfeSeries: 1, nextNfeNumber: 2,
      defaultCfop: "5102", defaultNcm: "21069090", defaultCsosn: "102",
    };
  }

  it("emite NFCE simulada com status AUTHORIZED", async () => {
    db.findOrder.mockResolvedValue(makeOrder());
    db.findFiscalEmission.mockResolvedValue(null); // no existing active
    db.findFiscalConfig.mockResolvedValue(makeFiscalConfig());
    db.updateFiscalConfig.mockResolvedValue({ nextNfceNumber: 2, nextNfeNumber: 1, nfceSeries: 1, nfeSeries: 1 });
    db.createFiscalEmission.mockResolvedValue({ id: "em-1", status: "AUTHORIZED", accessKey: "1".repeat(44) });

    const result = await issueFiscalEmission(operatorActor, { orderId: "order-1", model: "NFCE" });
    expect(result).toMatchObject({ status: "AUTHORIZED" });
    expect(db.createFiscalEmission).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ model: "NFCE", status: "AUTHORIZED" }),
    }));
  });

  it("bloqueia emissão duplicada AUTHORIZED para mesmo orderId+model", async () => {
    db.findOrder.mockResolvedValue(makeOrder());
    db.findFiscalEmission.mockResolvedValue({ id: "em-1", status: "AUTHORIZED" });
    await expect(issueFiscalEmission(operatorActor, { orderId: "order-1", model: "NFCE" }))
      .rejects.toMatchObject({ status: 409 });
  });

  it("exige FiscalConfig configurada", async () => {
    db.findOrder.mockResolvedValue(makeOrder());
    db.findFiscalEmission.mockResolvedValue(null);
    db.findFiscalConfig.mockResolvedValue(null);
    await expect(issueFiscalEmission(operatorActor, { orderId: "order-1", model: "NFCE" }))
      .rejects.toMatchObject({ status: 422 });
  });

  it("rejeita pedido não pago", async () => {
    db.findOrder.mockResolvedValue({ ...makeOrder(), paymentStatus: "PENDING" });
    db.findFiscalEmission.mockResolvedValue(null);
    await expect(issueFiscalEmission(operatorActor, { orderId: "order-1", model: "NFCE" }))
      .rejects.toMatchObject({ status: 409 });
  });
});

describe("cancelFiscalEmission", () => {
  it("cancela emissão com motivo válido", async () => {
    db.findFiscalEmission.mockResolvedValue({ id: "em-1", status: "AUTHORIZED", organizationId: "org-1" });
    db.updateFiscalEmission.mockResolvedValue({ id: "em-1", status: "CANCELED" });
    const result = await cancelFiscalEmission(adminActor, { emissionId: "em-1", cancelReason: "Motivo de cancelamento com tamanho suficiente" });
    expect(result.status).toBe("CANCELED");
  });

  it("rejeita cancelamento de emissão já cancelada", async () => {
    db.findFiscalEmission.mockResolvedValue({ id: "em-1", status: "CANCELED", organizationId: "org-1" });
    await expect(cancelFiscalEmission(adminActor, { emissionId: "em-1", cancelReason: "Motivo de cancelamento válido" }))
      .rejects.toMatchObject({ status: 409 });
  });

  it("rejeita OPERATOR (não ADMIN/OWNER)", async () => {
    await expect(cancelFiscalEmission(operatorActor, { emissionId: "em-1", cancelReason: "x" }))
      .rejects.toMatchObject({ status: 403 });
  });
});

// ---------------------------------------------------------------------------
// Webhook delivery
// ---------------------------------------------------------------------------
function makeSecret() { return randomBytes(32).toString("hex"); }
// HMAC now computed over Buffer bytes (fix #4)
function makeSignatureBuffer(secret: string, timestamp: number, bodyBuf: Buffer) {
  const prefix = Buffer.from(`${timestamp}.`);
  return createHmac("sha256", secret).update(Buffer.concat([prefix, bodyBuf])).digest("hex");
}

describe("processDeliveryWebhook", () => {
  // externalOrderId é obrigatório (fix #3); items com name obrigatório (fix #2)
  const validPayload = { externalOrderId: "ext-1", deliveryFee: "5.00", items: [{ name: "Prato A", quantity: 1, unitPrice: "30.00" }] };
  const bodyBuf = Buffer.from(JSON.stringify(validPayload));

  function makeIntegration(secret: string) {
    return { id: "int-1", channel: "IFOOD", enabled: true, organizationId: "org-1", webhookSecretEncrypted: `enc:${secret}` };
  }

  it("rejeita quando timestamp expirado (> 5 min)", async () => {
    db.findIntegration.mockResolvedValue(makeIntegration(makeSecret()));
    const expiredTs = Date.now() - 6 * 60 * 1000;
    await expect(processDeliveryWebhook("int-1", bodyBuf, String(expiredTs), "sig"))
      .rejects.toMatchObject({ status: 401 });
  });

  it("rejeita assinatura HMAC inválida", async () => {
    const secret = makeSecret();
    db.findIntegration.mockResolvedValue(makeIntegration(secret));
    const ts = Date.now();
    await expect(processDeliveryWebhook("int-1", bodyBuf, String(ts), "invalidsig"))
      .rejects.toMatchObject({ status: 401 });
  });

  it("retorna idempotente se P2002 (externalOrderId duplicado)", async () => {
    const secret = makeSecret();
    const ts = Date.now();
    const sig = makeSignatureBuffer(secret, ts, bodyBuf);
    db.findIntegration.mockResolvedValue(makeIntegration(secret));
    // Simula P2002 no create e tx.order.findFirst retorna pedido existente (fix #3)
    db.createOrder.mockRejectedValue({ code: "P2002" });
    db.findOrder.mockResolvedValue({ id: "order-existing" }); // tx.order.findFirst no catch
    db.findManyMenuItem.mockResolvedValue([{ id: "mi-1", name: "Prato A", price: new Prisma.Decimal("30.00"), active: true, organizationId: "org-1" }]);
    db.findUser.mockResolvedValue({ id: "u-sys", organizationId: "org-1" }); // systemUser

    const result = await processDeliveryWebhook("int-1", bodyBuf, String(ts), sig);
    expect(result.idempotent).toBe(true);
    expect(result.orderId).toBe("order-existing");
  });

  it("cria pedido com HMAC válido sobre Buffer (fix #4)", async () => {
    const secret = makeSecret();
    const ts = Date.now();
    const sig = makeSignatureBuffer(secret, ts, bodyBuf);
    db.findIntegration.mockResolvedValue(makeIntegration(secret));
    db.findUser.mockResolvedValue({ id: "u-sys", organizationId: "org-1" }); // systemUser (fix #1)
    db.findManyMenuItem.mockResolvedValue([{ id: "mi-1", name: "Prato A", price: new Prisma.Decimal("30.00"), active: true, organizationId: "org-1" }]);
    db.createOrder.mockResolvedValue({ id: "order-new" });
    db.createManyOrderItem.mockResolvedValue({ count: 1 });
    db.updateOrg.mockResolvedValue({ nextOrderNumber: 42 });

    const result = await processDeliveryWebhook("int-1", bodyBuf, String(ts), sig);
    expect(result.idempotent).toBe(false);
    expect(db.createOrder).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ externalOrderId: "ext-1", createdBy: "u-sys" }),
    }));
    // Fix #2: OrderItem persistido
    expect(db.createManyOrderItem).toHaveBeenCalled();
  });

  it("rejeita quando externalOrderId ausente (fix #3)", async () => {
    const secret = makeSecret();
    const ts = Date.now();
    const noExtBuf = Buffer.from(JSON.stringify({ items: [{ name: "Prato A", quantity: 1, unitPrice: "30.00" }] }));
    const sig = makeSignatureBuffer(secret, ts, noExtBuf);
    db.findIntegration.mockResolvedValue(makeIntegration(secret));
    await expect(processDeliveryWebhook("int-1", noExtBuf, String(ts), sig))
      .rejects.toThrow();
  });

  it("rejeita integração desabilitada (404)", async () => {
    db.findIntegration.mockResolvedValue(null);
    await expect(processDeliveryWebhook("int-x", bodyBuf, String(Date.now()), "sig"))
      .rejects.toMatchObject({ status: 404 });
  });

  it("rejeita quando item não encontrado no cardápio", async () => {
    const secret = makeSecret();
    const ts = Date.now();
    const sig = makeSignatureBuffer(secret, ts, bodyBuf);
    db.findIntegration.mockResolvedValue(makeIntegration(secret));
    db.findUser.mockResolvedValue({ id: "u-sys", organizationId: "org-1" }); // systemUser
    db.findManyMenuItem.mockResolvedValue([]); // cardápio vazio
    await expect(processDeliveryWebhook("int-1", bodyBuf, String(ts), sig))
      .rejects.toMatchObject({ status: 400 });
  });
});

// ---------------------------------------------------------------------------
// transitionDeliveryStatus — RBAC e transição inválida
// ---------------------------------------------------------------------------
describe("transitionDeliveryStatus", () => {
  it("rejeita VIEWER", async () => {
    await expect(transitionDeliveryStatus(viewerActor, { orderId: "o1", deliveryStatus: "ACCEPTED" }))
      .rejects.toMatchObject({ status: 403 });
  });

  it("rejeita transição inválida (DELIVERED -> ACCEPTED)", async () => {
    db.findOrder.mockResolvedValue({ id: "o1", deliveryStatus: "DELIVERED", type: "DELIVERY", organizationId: "org-1" });
    await expect(transitionDeliveryStatus(operatorActor, { orderId: "o1", deliveryStatus: "ACCEPTED" }))
      .rejects.toMatchObject({ status: 409 });
  });

  it("transiciona corretamente PENDING_ACCEPTANCE -> ACCEPTED", async () => {
    db.findOrder.mockResolvedValue({ id: "o1", deliveryStatus: "PENDING_ACCEPTANCE", type: "DELIVERY", organizationId: "org-1" });
    db.updateOrder.mockResolvedValue({ id: "o1", deliveryStatus: "ACCEPTED" });
    const result = await transitionDeliveryStatus(operatorActor, { orderId: "o1", deliveryStatus: "ACCEPTED" });
    expect(result.deliveryStatus).toBe("ACCEPTED");
  });
});

// ---------------------------------------------------------------------------
// Multi-tenant isolation
// ---------------------------------------------------------------------------
describe("multi-tenant isolation", () => {
  it("issueFiscalEmission filtra por organizationId da sessão", async () => {
    db.findOrder.mockResolvedValue(null);
    await expect(issueFiscalEmission(operatorActor, { orderId: "foreign-order", model: "NFCE" }))
      .rejects.toMatchObject({ status: 404 });
    expect(db.findOrder).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ organizationId: "org-1" }),
    }));
  });
});
