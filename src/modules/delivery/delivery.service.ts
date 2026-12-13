import { z } from "zod";
import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { prisma, transaction } from "@/shared/lib/prisma";
import { type Actor, assertRole } from "@/shared/lib/auth";
import { assert, DomainError } from "@/shared/lib/errors";
import { audit } from "@/shared/lib/audit";
import { money, dec } from "@/shared/lib/money";
import { encrypt, decrypt } from "@/shared/lib/crypto";

const DELIVERY_MANAGE_ROLES = ["OWNER", "ADMIN"] as const;
const DELIVERY_OP_ROLES = ["OWNER", "ADMIN", "OPERATOR"] as const;
const DELIVERY_VIEW_ROLES = ["OWNER", "ADMIN", "OPERATOR", "VIEWER"] as const;

const REPLAY_WINDOW_MS = 5 * 60 * 1000;

// ---------------------------------------------------------------------------
// saveDeliveryIntegration
// ---------------------------------------------------------------------------
const integrationSchema = z.object({
  channel: z.enum(["DIRECT", "WHATSAPP", "IFOOD", "RAPPI", "AIQFOME", "OTHER"]),
  enabled: z.boolean().default(false),
  label: z.string().trim().max(80).optional(),
});

export async function saveDeliveryIntegration(actor: Actor, input: unknown) {
  assertRole(actor, [...DELIVERY_MANAGE_ROLES]);
  const d = integrationSchema.parse(input);

  const result = await prisma.deliveryIntegration.upsert({
    where: { organizationId_channel: { organizationId: actor.organizationId, channel: d.channel } },
    create: { id: `di_${randomBytes(8).toString("hex")}`, organizationId: actor.organizationId, channel: d.channel, enabled: d.enabled, label: d.label ?? null, updatedAt: new Date() },
    update: { enabled: d.enabled, label: d.label ?? null, updatedAt: new Date() },
    select: { id: true, channel: true, enabled: true, label: true, hasSecret: false, webhookSecretEncrypted: false, createdAt: true },
  });

  return { id: result.id, channel: result.channel, enabled: result.enabled, label: result.label, hasSecret: false };
}

// ---------------------------------------------------------------------------
// rotateDeliveryWebhookSecret — returns plaintext secret ONCE
// ---------------------------------------------------------------------------
export async function rotateDeliveryWebhookSecret(actor: Actor, input: unknown) {
  assertRole(actor, [...DELIVERY_MANAGE_ROLES]);
  const { channel } = z.object({ channel: z.enum(["DIRECT", "WHATSAPP", "IFOOD", "RAPPI", "AIQFOME", "OTHER"]) }).parse(input);

  const integration = await prisma.deliveryIntegration.findUnique({
    where: { organizationId_channel: { organizationId: actor.organizationId, channel } },
  });
  assert(integration, "Integração de delivery não encontrada.", 404);

  const secret = randomBytes(32).toString("hex");
  const encrypted = encrypt(secret);

  await prisma.deliveryIntegration.update({
    where: { id: integration.id },
    data: { webhookSecretEncrypted: encrypted, updatedAt: new Date() },
  });

  const baseUrl = process.env.APP_URL ?? "https://passaprato.netlify.app";
  const webhookUrl = `${baseUrl}/api/webhooks/delivery/${integration.id}`;

  await audit(prisma as never, actor, "DELIVERY_SECRET_ROTATED", "DeliveryIntegration", integration.id, { channel });

  return { webhookUrl, secret, hasSecret: true };
}

// ---------------------------------------------------------------------------
// getDeliveryData
// ---------------------------------------------------------------------------
export async function getDeliveryData(actor: Actor) {
  assertRole(actor, [...DELIVERY_VIEW_ROLES]);
  const [integrations, orders] = await Promise.all([
    prisma.deliveryIntegration.findMany({
      where: { organizationId: actor.organizationId },
      select: { id: true, channel: true, enabled: true, label: true, createdAt: true, webhookSecretEncrypted: true },
    }),
    prisma.order.findMany({
      where: { organizationId: actor.organizationId, type: "DELIVERY" },
      include: { items: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);
  const baseUrl = process.env.APP_URL ?? "https://passaprato.netlify.app";
  return {
    integrations: integrations.map((i) => ({
      id: i.id,
      channel: i.channel,
      enabled: i.enabled,
      label: i.label,
      hasSecret: !!i.webhookSecretEncrypted,
      webhookUrl: `${baseUrl}/api/webhooks/delivery/${i.id}`,
    })),
    orders,
  };
}

// ---------------------------------------------------------------------------
// createManualDeliveryOrder
// ---------------------------------------------------------------------------
const manualDeliverySchema = z.object({
  channel: z.enum(["DIRECT", "WHATSAPP", "IFOOD", "RAPPI", "AIQFOME", "OTHER"]),
  customerName: z.string().trim().max(120).optional(),
  deliveryAddressSnapshot: z.string().trim().max(500).optional(),
  deliveryFee: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/).optional(),
  notes: z.string().trim().max(500).optional(),
  items: z.array(z.object({ menuItemId: z.string().min(1), quantity: z.coerce.number().int().min(1).max(999) })).min(1).max(100),
});

export async function createManualDeliveryOrder(actor: Actor, input: unknown) {
  assertRole(actor, [...DELIVERY_OP_ROLES]);
  const d = manualDeliverySchema.parse(input);

  return transaction(async (tx) => {
    const menu = await tx.menuItem.findMany({ where: { organizationId: actor.organizationId, id: { in: d.items.map((i) => i.menuItemId) }, active: true } });
    const items = d.items.map((i) => {
      const item = menu.find((m) => m.id === i.menuItemId);
      assert(item, "Há um item indisponível no cardápio.", 409);
      return { menuItemId: i.menuItemId, quantity: i.quantity, organizationId: actor.organizationId, name: item.name, unitPrice: item.price, totalPrice: money(item.price.mul(i.quantity)), notes: null };
    });
    const org = await tx.organization.update({ where: { id: actor.organizationId }, data: { nextOrderNumber: { increment: 1 } }, select: { nextOrderNumber: true } });
    const fee = d.deliveryFee ? money(d.deliveryFee) : dec(0);
    const order = await tx.order.create({
      data: {
        organizationId: actor.organizationId,
        number: org.nextOrderNumber,
        type: "DELIVERY",
        deliveryChannel: d.channel,
        deliveryStatus: "PENDING_ACCEPTANCE",
        deliveryFee: fee,
        deliveryAddressSnapshot: d.deliveryAddressSnapshot ?? null,
        customerName: d.customerName ?? null,
        notes: d.notes ?? null,
        createdBy: actor.userId,
        total: items.reduce((s, i) => s.plus(i.totalPrice), dec(0)).plus(fee),
      },
      include: { items: true },
    });
    await tx.orderItem.createMany({ data: items.map((i) => ({ ...i, orderId: order.id })) });
    await audit(tx, actor, "DELIVERY_ORDER_CREATED", "Order", order.id, { channel: d.channel });
    return order;
  });
}

// ---------------------------------------------------------------------------
// transitionDeliveryStatus
// ---------------------------------------------------------------------------
const DELIVERY_TRANSITIONS: Record<string, string[]> = {
  PENDING_ACCEPTANCE: ["ACCEPTED", "CANCELED"],
  ACCEPTED: ["PREPARING", "CANCELED"],
  PREPARING: ["READY_FOR_DISPATCH", "CANCELED"],
  READY_FOR_DISPATCH: ["OUT_FOR_DELIVERY", "CANCELED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "CANCELED"],
  DELIVERED: [],
  CANCELED: [],
};

const transitionDeliverySchema = z.object({
  orderId: z.string().min(1),
  deliveryStatus: z.enum(["PENDING_ACCEPTANCE", "ACCEPTED", "PREPARING", "READY_FOR_DISPATCH", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELED"]),
  courierName: z.string().trim().max(120).optional(),
});

export async function transitionDeliveryStatus(actor: Actor, input: unknown) {
  assertRole(actor, [...DELIVERY_OP_ROLES]);
  const d = transitionDeliverySchema.parse(input);

  return transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id: d.orderId, organizationId: actor.organizationId, type: "DELIVERY" } });
    assert(order, "Pedido de delivery não encontrado.", 404);

    const current = order.deliveryStatus ?? "PENDING_ACCEPTANCE";
    const allowed = DELIVERY_TRANSITIONS[current] ?? [];
    if (!allowed.includes(d.deliveryStatus)) throw new DomainError(`Transição de ${current} para ${d.deliveryStatus} não permitida.`, 409);

    const now = new Date();
    const extra: Record<string, unknown> = {};
    if (d.deliveryStatus === "OUT_FOR_DELIVERY") { extra.courierName = d.courierName ?? null; extra.dispatchedAt = now; }
    if (d.deliveryStatus === "DELIVERED") extra.deliveredAt = now;

    await tx.order.update({ where: { id: d.orderId }, data: { deliveryStatus: d.deliveryStatus, ...extra } });
    await audit(tx, actor, `DELIVERY_STATUS_${d.deliveryStatus}`, "Order", d.orderId, { courierName: d.courierName });
    return { orderId: d.orderId, deliveryStatus: d.deliveryStatus };
  });
}

// ---------------------------------------------------------------------------
// processWebhook — called by the route handler with raw body
// ---------------------------------------------------------------------------
export async function processDeliveryWebhook(
  integrationId: string,
  rawBody: string,
  timestampHeader: string | null,
  signatureHeader: string | null,
) {
  // Fetch integration
  const integration = await prisma.deliveryIntegration.findFirst({
    where: { id: integrationId, enabled: true },
  });
  if (!integration) throw new DomainError("Integração não encontrada ou desabilitada.", 404);
  if (!integration.webhookSecretEncrypted) throw new DomainError("Segredo do webhook não configurado.", 401);

  // Anti-replay: timestamp within ±5 min
  const ts = Number(timestampHeader);
  if (!timestampHeader || isNaN(ts) || Math.abs(Date.now() - ts) > REPLAY_WINDOW_MS) {
    throw new DomainError("Timestamp do webhook expirado ou ausente.", 401);
  }

  // HMAC-SHA256 verification
  const secret = decrypt(integration.webhookSecretEncrypted);
  const expected = createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest();
  const sig = signatureHeader ?? "";
  let sigBuf: Buffer;
  try { sigBuf = Buffer.from(sig, "hex"); } catch { sigBuf = Buffer.alloc(0); }
  const valid = sigBuf.length === expected.length && timingSafeEqual(sigBuf, expected);
  if (!valid) {
    throw new DomainError("Assinatura do webhook inválida.", 401);
  }

  // Parse payload
  const payload = JSON.parse(rawBody) as {
    externalOrderId?: string;
    deliveryFee?: string;
    deliveryAddressSnapshot?: string;
    customerName?: string;
    notes?: string;
    items?: { name: string; quantity: number; unitPrice: string }[];
  };

  const channel = integration.channel;
  const externalOrderId = payload.externalOrderId ?? null;

  // Idempotency by (organizationId, channel, externalOrderId)
  if (externalOrderId) {
    const existing = await prisma.order.findFirst({
      where: { organizationId: integration.organizationId, deliveryChannel: channel, externalOrderId },
    });
    if (existing) return { idempotent: true, orderId: existing.id };
  }

  // Create order
  return transaction(async (tx) => {
    const org = await tx.organization.update({
      where: { id: integration.organizationId },
      data: { nextOrderNumber: { increment: 1 } },
      select: { nextOrderNumber: true },
    });

    const fee = payload.deliveryFee ? money(payload.deliveryFee) : dec(0);
    const items = (payload.items ?? []).map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unitPrice: money(i.unitPrice),
      totalPrice: money(money(i.unitPrice).mul(i.quantity)),
    }));
    const itemsTotal = items.reduce((s, i) => s.plus(i.totalPrice), dec(0));

    const order = await tx.order.create({
      data: {
        organizationId: integration.organizationId,
        number: org.nextOrderNumber,
        type: "DELIVERY",
        deliveryChannel: channel,
        externalOrderId,
        deliveryStatus: "PENDING_ACCEPTANCE",
        deliveryFee: fee,
        deliveryAddressSnapshot: payload.deliveryAddressSnapshot ?? null,
        customerName: payload.customerName ?? null,
        notes: payload.notes ?? null,
        createdBy: integration.organizationId,
        total: itemsTotal.plus(fee),
      },
    });
    return { idempotent: false, orderId: order.id };
  });
}
