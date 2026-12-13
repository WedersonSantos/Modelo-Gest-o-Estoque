import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma, transaction } from "@/shared/lib/prisma";
import { type Actor, assertRole } from "@/shared/lib/auth";
import { assert, DomainError } from "@/shared/lib/errors";
import { audit } from "@/shared/lib/audit";
import { money } from "@/shared/lib/money";
import { ADMIN_ROLES } from "@/shared/lib/permissions";

const EMISSION_ROLES = ["OWNER", "ADMIN", "OPERATOR"] as const;
const VIEW_ROLES = ["OWNER", "ADMIN", "OPERATOR", "VIEWER"] as const;

// ---------------------------------------------------------------------------
// CNPJ / CPF validation helpers
// ---------------------------------------------------------------------------
function validateCnpjDigits(cnpj: string): boolean {
  if (!/^\d{14}$/.test(cnpj)) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;
  const calc = (weights: number[]) =>
    cnpj
      .split("")
      .slice(0, weights.length)
      .reduce((s, d, i) => s + Number(d) * weights[i]!, 0);
  const mod = (n: number) => { const r = n % 11; return r < 2 ? 0 : 11 - r; };
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  return mod(calc(w1)) === Number(cnpj[12]) && mod(calc(w2)) === Number(cnpj[13]);
}

export function validateCpfDigits(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf)) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;
  const sum = (weights: number[]) =>
    cpf.split("").slice(0, weights.length).reduce((s, d, i) => s + Number(d) * weights[i]!, 0);
  const mod = (n: number) => { const r = (n * 10) % 11; return r === 10 || r === 11 ? 0 : r; };
  return mod(sum([10, 9, 8, 7, 6, 5, 4, 3, 2])) === Number(cpf[9]) &&
         mod(sum([11, 10, 9, 8, 7, 6, 5, 4, 3, 2])) === Number(cpf[10]);
}

// ---------------------------------------------------------------------------
// saveFiscalConfig
// ---------------------------------------------------------------------------
const fiscalConfigSchema = z.object({
  cnpj: z.string().regex(/^\d{14}$/, "CNPJ deve ter 14 dígitos numéricos."),
  inscricaoEstadual: z.string().trim().max(20).optional(),
  regimeTributario: z.enum(["SIMPLES_NACIONAL", "LUCRO_PRESUMIDO", "LUCRO_REAL", "MEI"]),
  environment: z.enum(["HOMOLOGATION", "PRODUCTION"]).default("HOMOLOGATION"),
  provider: z.enum(["SIMULATED", "FOCUS_NFE", "NUVEM_FISCAL"]).default("SIMULATED"),
  nfceSeries: z.number().int().min(1).default(1),
  nfeSeries: z.number().int().min(1).default(1),
  defaultCfop: z.string().regex(/^\d{4}$/, "CFOP deve ter 4 dígitos.").default("5102"),
  defaultNcm: z.string().regex(/^\d{8}$/, "NCM deve ter 8 dígitos.").default("21069090"),
  defaultCsosn: z.string().max(10).default("102"),
});

export async function saveFiscalConfig(actor: Actor, input: unknown) {
  assertRole(actor, [...ADMIN_ROLES]);
  const d = fiscalConfigSchema.parse(input);
  assert(validateCnpjDigits(d.cnpj), "CNPJ inválido (dígitos verificadores incorretos).", 400);

  const result = await prisma.fiscalConfig.upsert({
    where: { organizationId: actor.organizationId },
    create: { id: `fc_${Date.now()}`, organizationId: actor.organizationId, ...d, updatedAt: new Date() },
    update: { ...d, updatedAt: new Date() },
  });

  await audit(prisma as never, actor, "FISCAL_CONFIG_SAVED", "FiscalConfig", result.id, {
    cnpj: d.cnpj.slice(0, 2) + "***",
    environment: d.environment,
    provider: d.provider,
  });
  return result;
}

// ---------------------------------------------------------------------------
// Fiscal provider adapter
// ---------------------------------------------------------------------------
interface EmissionPayload {
  model: "NFCE" | "NFE";
  series: number;
  number: number;
  cnpj: string;
  cfop: string;
  ncm: string;
  csosn: string;
  environment: string;
  items: { name: string; quantity: number; unitPrice: string; totalPrice: string }[];
  payments: { method: string; amount: string }[];
  totalAmount: string;
  customerDocument?: string;
}

interface AdapterResult {
  status: "AUTHORIZED" | "REJECTED";
  accessKey: string | null;
  protocol: string | null;
  errorMessage: string | null;
  responseJson: Record<string, unknown>;
}

function simulatedAdapter(payload: EmissionPayload): AdapterResult {
  const key = `${payload.environment === "HOMOLOGATION" ? "91" : "35"}${Date.now()}${payload.cnpj}${String(payload.number).padStart(9, "0")}`.slice(0, 44).padEnd(44, "0");
  return {
    status: "AUTHORIZED",
    accessKey: key,
    protocol: `HOM-${Date.now()}`,
    errorMessage: null,
    responseJson: { simulated: true, model: payload.model },
  };
}

function externalAdapter(provider: string): AdapterResult {
  return {
    status: "REJECTED",
    accessKey: null,
    protocol: null,
    errorMessage: `Provedor ${provider} requer credenciais configuradas no painel do fornecedor.`,
    responseJson: { provider, configured: false },
  };
}

// ---------------------------------------------------------------------------
// issueFiscalEmission
// ---------------------------------------------------------------------------
const issueSchema = z.object({
  orderId: z.string().min(1),
  model: z.enum(["NFCE", "NFE"]),
  customerDocument: z.string().regex(/^\d{11}$|^\d{14}$/).optional(),
});

export async function issueFiscalEmission(actor: Actor, input: unknown) {
  assertRole(actor, [...EMISSION_ROLES]);
  const d = issueSchema.parse(input);

  if (d.customerDocument) {
    const len = d.customerDocument.length;
    const valid = len === 11 ? validateCpfDigits(d.customerDocument) : validateCnpjDigits(d.customerDocument);
    assert(valid, "CPF/CNPJ do cliente inválido.", 400);
  }

  return transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id: d.orderId, organizationId: actor.organizationId },
      include: { items: true, payments: true },
    });
    assert(order, "Pedido não encontrado.", 404);
    assert(order.paymentStatus === "PAID", "Apenas pedidos pagos podem ter NFC-e/NF-e emitida.", 409);

    // Block duplicate active emission
    const existingActive = await tx.fiscalEmission.findFirst({
      where: { organizationId: actor.organizationId, orderId: d.orderId, model: d.model, status: "AUTHORIZED" },
    });
    assert(!existingActive, `Já existe uma ${d.model} autorizada para este pedido.`, 409);

    const config = await tx.fiscalConfig.findUnique({ where: { organizationId: actor.organizationId } });
    assert(config, "Configuração fiscal não encontrada. Configure o CNPJ e o regime tributário.", 422);

    // Atomic number increment — R6/R7 serializable via Prisma transaction
    const updated = await tx.fiscalConfig.update({
      where: { organizationId: actor.organizationId },
      data: d.model === "NFCE"
        ? { nextNfceNumber: { increment: 1 } }
        : { nextNfeNumber: { increment: 1 } },
      select: { nextNfceNumber: true, nextNfeNumber: true, nfceSeries: true, nfeSeries: true },
    });
    const series = d.model === "NFCE" ? updated.nfceSeries : updated.nfeSeries;
    const number = d.model === "NFCE" ? updated.nextNfceNumber - 1 : updated.nextNfeNumber - 1;

    const payload: EmissionPayload = {
      model: d.model,
      series,
      number,
      cnpj: config.cnpj,
      cfop: config.defaultCfop,
      ncm: config.defaultNcm,
      csosn: config.defaultCsosn,
      environment: config.environment,
      items: order.items.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        unitPrice: (i.unitPrice as Prisma.Decimal).toFixed(2),
        totalPrice: (i.totalPrice as Prisma.Decimal).toFixed(2),
      })),
      payments: order.payments.map((p) => ({
        method: p.method,
        amount: (p.amount as Prisma.Decimal).toFixed(2),
      })),
      totalAmount: (order.total as Prisma.Decimal).toFixed(2),
      customerDocument: d.customerDocument,
    };

    const result =
      config.provider === "SIMULATED"
        ? simulatedAdapter(payload)
        : externalAdapter(config.provider);

    const emission = await tx.fiscalEmission.create({
      data: {
        organizationId: actor.organizationId,
        orderId: d.orderId,
        model: d.model,
        series,
        number,
        status: result.status,
        accessKey: result.accessKey,
        protocol: result.protocol,
        customerDocument: d.customerDocument ?? null,
        totalAmount: money(payload.totalAmount),
        payloadJson: payload as never,
        responseJson: result.responseJson as never,
        errorMessage: result.errorMessage,
        issuedById: actor.userId,
      },
    });

    await audit(tx, actor, `FISCAL_${d.model}_${result.status}`, "FiscalEmission", emission.id, {
      orderId: d.orderId,
      number,
      series,
      accessKey: result.accessKey,
    });

    return emission;
  });
}

// ---------------------------------------------------------------------------
// cancelFiscalEmission
// ---------------------------------------------------------------------------
const cancelSchema = z.object({
  emissionId: z.string().min(1),
  cancelReason: z.string().trim().min(15, "Informe o motivo com ao menos 15 caracteres."),
});

export async function cancelFiscalEmission(actor: Actor, input: unknown) {
  assertRole(actor, [...ADMIN_ROLES]);
  const d = cancelSchema.parse(input);

  const emission = await prisma.fiscalEmission.findFirst({
    where: { id: d.emissionId, organizationId: actor.organizationId },
  });
  assert(emission, "Emissão fiscal não encontrada.", 404);
  if (emission.status === "CANCELED") throw new DomainError("Esta emissão já está cancelada.", 409);

  const updated = await prisma.fiscalEmission.update({
    where: { id: d.emissionId },
    data: { status: "CANCELED", canceledAt: new Date(), cancelReason: d.cancelReason },
  });

  await audit(prisma as never, actor, "FISCAL_EMISSION_CANCELED", "FiscalEmission", d.emissionId, {
    cancelReason: d.cancelReason,
  });
  return updated;
}

// ---------------------------------------------------------------------------
// getFiscalData
// ---------------------------------------------------------------------------
export async function getFiscalData(actor: Actor) {
  assertRole(actor, [...VIEW_ROLES]);
  const [config, emissions] = await Promise.all([
    prisma.fiscalConfig.findUnique({ where: { organizationId: actor.organizationId } }),
    prisma.fiscalEmission.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { issuedAt: "desc" },
      take: 100,
    }),
  ]);
  return { config, emissions };
}
