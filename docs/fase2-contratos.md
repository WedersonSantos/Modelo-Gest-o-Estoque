# Contratos Fase 2 — Cardápio Digital, Ficha Técnica e Relatórios

## 1. Schema — alterações (migration 20261213000002)

### Organization
| Campo | Tipo | Notas |
|---|---|---|
| slug | String? @unique | 3–60 chars `[a-z0-9-]`; NULL quando não configurado |
| publicMenuEnabled | Boolean default(false) | CHECK: só pode ser true quando slug NOT NULL e len(trim(slug)) >= 3 |

### MenuItem
| Campo | Tipo | Notas |
|---|---|---|
| category | String? | Agrupamento livre no cardápio; retrocompatível |

### MenuItemIngredient (nova tabela)
| Campo | Tipo | Notas |
|---|---|---|
| id | String @id | cuid |
| organizationId | String | FK Organization |
| menuItemId | String | FK MenuItem (composta com organizationId) |
| productId | String | FK Product (composta com organizationId) |
| quantity | Decimal(14,4) | > 0 |
| unit | Unit (enum) | Sempre igual a product.unit — SEM CONVERSÃO DE UNIDADES NA FASE 2 |
| createdAt / updatedAt | DateTime | — |

### Order
| Campo | Tipo | Notas |
|---|---|---|
| stockDeductedAt | DateTime? | Preenchido atomicamente no payOrder; garante idempotência da baixa |

### Restrições de estoque (N2)
- Constraint `product_stock_limits` em `Product` relaxada: removido `currentStock >= 0` (saldo negativo permitido para ficha técnica).
- Constraint `movement_values` em `StockMovement` relaxada: removidos `stockBefore >= 0` e `stockAfter >= 0` (relação stockAfter = stockBefore ± quantity mantida).

---

## 2. Cardápio Digital Público

### `getPublicMenuBySlug(slug: string): Promise<PublicMenuResult>`
- **Importar de:** `@/modules/menu-public/menu-public.service`
- **Uso em Server Component (Dev2):**
  ```ts
  import { getPublicMenuBySlug } from "@/modules/menu-public/menu-public.service";
  // Chame diretamente no Server Component — sem fetch HTTP.
  const menu = await getPublicMenuBySlug(params.slug);
  ```
- **Retorno (somente dados públicos — ZERO organizationId, ZERO custo, ZERO estoque, ZERO PII):**
  ```ts
  {
    restaurantName: string;
    slug: string;
    items: Array<{
      id: string;
      name: string;
      description: string | null;
      category: string | null;  // para agrupar itens no cardápio
      price: string;            // "29.90" — Decimal serializado como string
      available: boolean;
    }>;
  }
  ```
- **Anti-enumeração:** retorna **sempre** o mesmo erro 404 para slug inexistente E para `publicMenuEnabled = false`.
- **Slug inválido** (< 3 chars, caracteres proibidos): 404 imediato, sem query ao banco.

### REST `GET /api/cardapio/[slug]`
- Rota pública (sem autenticação). Reutiliza `getPublicMenuBySlug`.

### REST `GET /api/cardapio/config`
- Autenticada (OWNER/ADMIN). Retorna: `{ slug, publicMenuEnabled, publicUrl, qrDataUrl }`.
- `qrDataUrl`: PNG base64 para exibir no painel.

### Command `updatePublicMenuSettings` (OWNER/ADMIN)
- Payload: `{ slug: string, publicMenuEnabled: boolean }`.
- Valida regex `^[a-z0-9-]{3,60}$`, unicidade do slug entre orgs, e impede ativar sem slug válido.
- Grava AuditLog `PUBLIC_MENU_SETTINGS_UPDATED`.

---

## 3. Ficha Técnica

### Commands (RBAC: OWNER/ADMIN/BUYER)

#### `saveRecipeIngredient`
```ts
{ menuItemId: string, productId: string, quantity: string }
// quantity: string numérico > 0, até 4 casas decimais
```
- Faz upsert do par (menuItemId, productId).
- `unit` é sempre copiado de `product.unit` — **sem conversão de unidades na Fase 2**.

#### `removeRecipeIngredient`
```ts
{ menuItemId: string, productId: string }
```
- Retorna 404 se o ingrediente não existir para aquela org.

### Query `getRecipeByMenuItem(actor, menuItemId)`
- Retorna ingredientes + `estimatedCost` (soma de `averageCost × quantity`).
- **`estimatedCost` é calculado APENAS no painel interno** — nunca exposto no cardápio público.

---

## 4. Baixa Automática de Estoque

Integrada atomicamente em `payOrder` (`src/modules/pdv/payment.service.ts`):

1. Se `order.stockDeductedAt !== null` → **idempotente, pula**.
2. Busca `MenuItemIngredient` dos itens do pedido.
3. Agrega consumo por `productId` em `Decimal` (evita floating point).
4. Para cada produto: cria `StockMovement` (`type=CONSUMPTION, direction=OUT, referenceType=ORDER_SALE`) e atualiza `Product.currentStock`.
5. Se `stockAfter < 0` → grava AuditLog `STOCK_NEGATIVE_AFTER_SALE` com: `productId`, `productName`, `requestedQuantity`, `previousBalance`, `resultingBalance`, `orderId` — a venda **não é bloqueada** (R9).
6. Atualiza `order.stockDeductedAt = now()`.

---

## 5. Relatórios Operacionais

### `GET /api/relatorios/operacionais?from=YYYY-MM-DD&to=YYYY-MM-DD`
- **RBAC:** OWNER, ADMIN, OPERATOR, VIEWER. KITCHEN: **403**.
- Padrão: últimos 30 dias quando `from`/`to` omitidos.
- Considera pedidos com `paymentStatus=PAID` e `status NOT IN (DRAFT, CANCELED)`.
- **Retorno:**
  ```ts
  {
    from: string;  // ISO 8601
    to: string;
    topItems: Array<{ menuItemId, name, quantitySold: string, totalRevenue: string }>;
    peakHours: Array<{ hour: number, ordersCount: number, totalRevenue: string }>;
    channelVolume: Array<{ channel: "TABLE"|"TAKEAWAY"|"DELIVERY", ordersCount: number, totalRevenue: string }>;
  }
  ```
- `peakHours` usa `AT TIME ZONE 'America/Sao_Paulo'` em SQL parametrizado com `organizationId` da sessão.

---

## 6. Restrições de Arquitetura

- `organizationId` vem **exclusivamente da sessão autenticada** em todas as rotas privadas.
- A rota pública `/api/cardapio/[slug]` expõe **APENAS** os campos listados em `PublicMenuResult`.
- Não há conversão de unidades na Fase 2 — `unit` de `MenuItemIngredient` = `product.unit`.
- `Decimal` é usado em toda aritmética de quantidade/custo no servidor; strings são usadas apenas na serialização JSON.
