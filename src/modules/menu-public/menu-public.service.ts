import { z } from "zod";
import { prisma } from "@/shared/lib/prisma";
import { type Actor, assertRole } from "@/shared/lib/auth";
import { assert, DomainError } from "@/shared/lib/errors";
import { audit } from "@/shared/lib/audit";
import { ADMIN_ROLES } from "@/shared/lib/permissions";

const SLUG_RE = /^[a-z0-9-]{3,60}$/;

const updatePublicMenuSchema = z.object({
  slug: z
    .string()
    .regex(SLUG_RE, "O slug deve ter 3–60 caracteres (letras minúsculas, números e hífens)."),
  publicMenuEnabled: z.boolean(),
});

export type PublicMenuItem = {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  price: string;
  available: boolean;
};

export type PublicMenuResult = {
  restaurantName: string;
  slug: string;
  items: PublicMenuItem[];
};

/** Returns the same 404 for slug-not-found and publicMenuEnabled=false (anti-enumeration). */
export async function getPublicMenuBySlug(slug: string): Promise<PublicMenuResult> {
  if (!SLUG_RE.test(slug)) throw new DomainError("Cardápio não encontrado.", 404);

  const org = await prisma.organization.findFirst({
    where: { slug, publicMenuEnabled: true },
    select: {
      name: true,
      slug: true,
      menuItems: {
        where: { active: true },
        select: { id: true, name: true, description: true, category: true, price: true, active: true },
        orderBy: [{ category: "asc" }, { name: "asc" }],
      },
    },
  });

  if (!org) throw new DomainError("Cardápio não encontrado.", 404);

  return {
    restaurantName: org.name,
    slug: org.slug!,
    items: org.menuItems.map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      category: m.category,
      price: m.price.toFixed(2),
      available: m.active,
    })),
  };
}

export async function updatePublicMenuSettings(actor: Actor, input: unknown) {
  assertRole(actor, ADMIN_ROLES);
  const d = updatePublicMenuSchema.parse(input);

  if (d.publicMenuEnabled && !SLUG_RE.test(d.slug)) {
    throw new DomainError("Slug inválido. Informe um slug válido para ativar o cardápio público.", 400);
  }

  const existing = await prisma.organization.findFirst({
    where: { slug: d.slug, id: { not: actor.organizationId } },
    select: { id: true },
  });
  assert(!existing, "Este slug já está em uso por outra conta.", 409);

  await prisma.organization.update({
    where: { id: actor.organizationId },
    data: { slug: d.slug, publicMenuEnabled: d.publicMenuEnabled },
  });

  await audit(prisma as never, actor, "PUBLIC_MENU_SETTINGS_UPDATED", "Organization", actor.organizationId, {
    slug: d.slug,
    publicMenuEnabled: d.publicMenuEnabled,
  });

  return { slug: d.slug, publicMenuEnabled: d.publicMenuEnabled };
}

export async function getPublicMenuConfig(actor: Actor) {
  assertRole(actor, ADMIN_ROLES);

  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: actor.organizationId },
    select: { slug: true, publicMenuEnabled: true },
  });

  const baseUrl = process.env.APP_URL ?? "https://passaprato.netlify.app";
  const publicUrl = org.slug ? `${baseUrl}/cardapio/${org.slug}` : null;

  let qrDataUrl: string | null = null;
  if (publicUrl) {
    const qrcode = await import("qrcode");
    qrDataUrl = await qrcode.toDataURL(publicUrl, { width: 256, margin: 2 });
  }

  return {
    slug: org.slug,
    publicMenuEnabled: org.publicMenuEnabled,
    publicUrl,
    qrDataUrl,
  };
}
