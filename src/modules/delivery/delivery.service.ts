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
const webhookPayloadSchema = z.object({
  externalOrderId: z.string().trim().min(1).max(120),
  deliveryFee: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/).optional(),
  deliveryAddressSnapshot: z.string().trim().max(500).optional(),
  customerName: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
  items: z.array(z.object({
    menuItemId: z.string().min(1).optional(),
    name: z.string().trim().min(1).max(200),
    quantity: z.number().int().min(1).max(999),
    unitPrice: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/),
  })).min(1).max(100),
});

export async function processDeliveryWebhook(
  integrationId: string,
  rawBodyBuffer: Buffer,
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

  // HMAC-SHA256 over raw bytes — fix #4: compute over Buffer concat
  const secret = decrypt(integration.webhookSecretEncrypted);
  const prefixBuf = Buffer.from(`${ts}.`);
  const expected = createHmac("sha256", secret).update(Buffer.concat([prefixBuf, rawBodyBuffer])).digest();
  const sig = signatureHeader ?? "";
  let sigBuf: Buffer;
  try { sigBuf = Buffer.from(sig, "hex"); } catch { sigBuf = Buffer.alloc(0); }
  const valid = sigBuf.length === expected.length && timingSafeEqual(sigBuf, expected);
  if (!valid) throw new DomainError("Assinatura do webhook inválida.", 401);

  // Parse payload (after HMAC validated) — fix #3: externalOrderId obrigatório
  const rawBodyStr = rawBodyBuffer.toString("utf8");
  const payload = webhookPayloadSchema.parse(JSON.parse(rawBodyStr));
  const { externalOrderId } = payload;
  const channel = integration.channel;

  // Fix #3: idempotência dentro da transação, capturando P2002
  return transaction(async (tx) => {
    // Fix #1: buscar usuário ativo OWNER/ADMIN da organização para createdBy
    const systemUser = await tx.user.findFirst({
      where: { organizationId: integration.organizationId, active: true, role: { in: ["OWNER", "ADMIN"] } },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (!systemUser) throw new DomainError("Organização sem usuário ativo para criação do pedido.", 422);

    const org = await tx.organization.update({
      where: { id: integration.organizationId },
      data: { nextOrderNumber: { increment: 1 } },
      select: { nextOrderNumber: true },
    });

    // Fix #2: resolver itens por menuItemId ou nome (case-insensitive)
    const menuItemIds = payload.items.filter((i) => i.menuItemId).map((i) => i.menuItemId!);
    const menuByIds = menuItemIds.length > 0
      ? await tx.menuItem.findMany({ where: { organizationId: integration.organizationId, id: { in: menuItemIds }, active: true } })
      : [];
    const menuAll = await tx.menuItem.findMany({ where: { organizationId: integration.organizationId, active: true } });

    const resolvedItems = payload.items.map((i) => {
      let menuItem = i.menuItemId ? menuByIds.find((m) => m.id === i.menuItemId) : undefined;
      if (!menuItem) {
        const nameLower = i.name.toLowerCase();
        menuItem = menuAll.find((m) => m.name.toLowerCase() === nameLower);
      }
      if (!menuItem) throw new DomainError(`Item "${i.name}" não encontrado no cardápio da organização.`, 400);
      return {
        organizationId: integration.organizationId,
        name: menuItem.name,
        menuItemId: menuItem.id,
        quantity: i.quantity,
        unitPrice: menuItem.price,
        totalPrice: money(menuItem.price.mul(i.quantity)),
        notes: null as string | null,
      };
    });

    const fee = payload.deliveryFee ? money(payload.deliveryFee) : dec(0);
    const itemsTotal = resolvedItems.reduce((s, i) => s.plus(i.totalPrice), dec(0));

    try {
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
          createdBy: systemUser.id,
          total: itemsTotal.plus(fee),
        },
      });
      await tx.orderItem.createMany({ data: resolvedItems.map((i) => ({ ...i, orderId: order.id })) });
      return { idempotent: false, orderId: order.id };
    } catch (err) {
      // P2002 = unique constraint violation on (organizationId, deliveryChannel, externalOrderId)
      if ((err as { code?: string }).code === "P2002") {
        const existing = await tx.order.findFirst({
          where: { organizationId: integration.organizationId, deliveryChannel: channel, externalOrderId },
          select: { id: true },
        });
        if (existing) return { idempotent: true, orderId: existing.id };
      }
      throw err;
    }
  });
}
