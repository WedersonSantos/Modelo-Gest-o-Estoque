import { z } from "zod";
import { prisma } from "@/shared/lib/prisma";
import { type Actor, assertRole } from "@/shared/lib/auth";
import { assert } from "@/shared/lib/errors";
import { BUYING_ROLES } from "@/shared/lib/permissions";

const RECIPE_ROLES = BUYING_ROLES;

const saveIngredientSchema = z.object({
  menuItemId: z.string().min(1),
  productId: z.string().min(1),
  quantity: z
    .string()
    .regex(/^\d{1,10}(\.\d{1,4})?$/, "Informe uma quantidade válida.")
    .refine((v) => Number(v) > 0, "A quantidade deve ser positiva."),
});

const removeIngredientSchema = z.object({
  menuItemId: z.string().min(1),
  productId: z.string().min(1),
});

export async function saveRecipeIngredient(actor: Actor, input: unknown) {
  assertRole(actor, RECIPE_ROLES);
  const d = saveIngredientSchema.parse(input);

  const menuItem = await prisma.menuItem.findFirst({
    where: { id: d.menuItemId, organizationId: actor.organizationId },
    select: { id: true },
  });
  assert(menuItem, "Item de cardápio não encontrado.", 404);

  const product = await prisma.product.findFirst({
    where: { id: d.productId, organizationId: actor.organizationId },
    select: { id: true, unit: true },
  });
  assert(product, "Produto não encontrado.", 404);

  const ingredient = await prisma.menuItemIngredient.upsert({
    where: {
      organizationId_menuItemId_productId: {
        organizationId: actor.organizationId,
        menuItemId: d.menuItemId,
        productId: d.productId,
      },
    },
    create: {
      organizationId: actor.organizationId,
      menuItemId: d.menuItemId,
      productId: d.productId,
      quantity: d.quantity,
      unit: product.unit,
      updatedAt: new Date(),
    },
    update: {
      quantity: d.quantity,
      unit: product.unit,
      updatedAt: new Date(),
    },
  });

  return ingredient;
}

export async function removeRecipeIngredient(actor: Actor, input: unknown) {
  assertRole(actor, RECIPE_ROLES);
  const d = removeIngredientSchema.parse(input);

  const deleted = await prisma.menuItemIngredient.deleteMany({
    where: {
      organizationId: actor.organizationId,
      menuItemId: d.menuItemId,
      productId: d.productId,
    },
  });
  assert(deleted.count > 0, "Ingrediente não encontrado na ficha técnica.", 404);
  return { deleted: deleted.count };
}

export async function getRecipeByMenuItem(actor: Actor, menuItemId: string) {
  assertRole(actor, RECIPE_ROLES);

  const menuItem = await prisma.menuItem.findFirst({
    where: { id: menuItemId, organizationId: actor.organizationId },
    select: { id: true, name: true, price: true },
  });
  assert(menuItem, "Item de cardápio não encontrado.", 404);

  const ingredients = await prisma.menuItemIngredient.findMany({
    where: { menuItemId, organizationId: actor.organizationId },
    include: {
      product: { select: { id: true, name: true, unit: true, averageCost: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  const { Prisma } = await import("@prisma/client");
  const estimatedCost = ingredients.reduce(
    (sum, ing) => sum.plus(ing.product.averageCost.times(ing.quantity)),
    new Prisma.Decimal(0)
  );

  return {
    menuItemId: menuItem.id,
    menuItemName: menuItem.name,
    estimatedCost: estimatedCost.toFixed(4),
    ingredients: ingredients.map((ing) => ({
      productId: ing.product.id,
      productName: ing.product.name,
      quantity: ing.quantity.toFixed(4),
      unit: ing.unit,
      unitCost: ing.product.averageCost.toFixed(4),
    })),
  };
}
