# Fase 1 PDV — Contratos de API

Referência para o Dev2 (Bloco 2 — UI). Todos os commands mutam via `POST /api/commands` com body `{ command, payload }`. Respostas de sucesso: `{ ok: true, result: ... }`. Erros: `{ error: string }` + status HTTP.

---

## GET /api/caixa

Retorna a sessão de caixa atual (OPEN) ou `null`.

```
GET /api/caixa
→ 200 { session: CashSession | null }
```

Com histórico:
```
GET /api/caixa?history=1
→ 200 [ CashSession, ... ]   (últimas 50, decrescente)
```

**RBAC**: `getCurrentCashSession` → OWNER, ADMIN, OPERATOR; `getCashSessionHistory` → OWNER, ADMIN.

---

## Mesas — DiningTable

### listTables (via server component ou GET)

Chamada direta no server component: `listTables(actor)` retorna `DiningTable[]` ordenado por `number`.

**RBAC**: OWNER, ADMIN, OPERATOR.

### saveTable

```jsonc
// Criar
{ "command": "saveTable", "payload": { "number": 1, "label": "Varanda A", "capacity": 4 } }
// Atualizar
{ "command": "saveTable", "payload": { "id": "table-id", "number": 1, "label": "Varanda B" } }
→ 200 { ok: true, result: DiningTable }
```

Campos:
| Campo | Tipo | Obrigatório | Notas |
|---|---|---|---|
| `id` | string | não | Se presente, atualiza; senão cria |
| `number` | int (1–9999) | sim | Único por organização |
| `label` | string (max 60) | não | Rótulo livre |
| `capacity` | int (1–100) | não | Número de lugares |

Erros: 403 (RBAC), 404 (mesa não encontrada), 409 (number duplicado → P2002).
**RBAC**: OWNER, ADMIN apenas.

### updateTableStatus

```jsonc
{ "command": "updateTableStatus", "payload": { "id": "table-id", "status": "RESERVED" } }
→ 200 { ok: true, result: DiningTable }
```

`status`: `"FREE"` | `"OCCUPIED"` | `"RESERVED"`.
**RBAC**: OWNER, ADMIN, OPERATOR.

---

## Caixa — CashSession

### openCashSession

```jsonc
{ "command": "openCashSession", "payload": { "openingBalance": "50.00", "notes": "Abertura turno manhã" } }
→ 200 { ok: true, result: CashSession }
```

Campos:
| Campo | Tipo | Obrigatório |
|---|---|---|
| `openingBalance` | string Decimal ≥ 0 | sim |
| `notes` | string (max 500) | não |

Erros: 403 (RBAC), 409 (já existe caixa aberto).
**RBAC**: OWNER, ADMIN.

### closeCashSession

```jsonc
{ "command": "closeCashSession", "payload": { "closingBalance": "280.50", "notes": "Fechamento turno" } }
→ 200 { ok: true, result: CashSession }
```

**R2**: Retorna 409 se houver pedidos com `paymentStatus = PENDING` e `status NOT IN (DRAFT, CANCELED)`.

Campos:
| Campo | Tipo | Obrigatório |
|---|---|---|
| `closingBalance` | string Decimal ≥ 0 | sim |
| `notes` | string (max 500) | não |

Erros: 403 (RBAC), 404 (nenhum caixa aberto), 409 (pedidos abertos).
**RBAC**: OWNER, ADMIN.

---

## Pagamento — OrderPayment

### payOrder

```jsonc
{
  "command": "payOrder",
  "payload": {
    "orderId": "order-id",
    "cashSessionId": "session-id",
    "payments": [
      { "method": "PIX", "amount": "100.00" }
    ]
  }
}
→ 200 { ok: true, result: { idempotent: false, payments: OrderPayment[] } }
```

**Pagamento único com dinheiro e troco:**
```jsonc
"payments": [
  { "method": "CASH", "amount": "45.00", "receivedAmount": "50.00" }
]
// changeAmount calculado automaticamente: 5.00
```

**Split igualitário (3 parcelas):**
```jsonc
"payments": [
  { "method": "CREDIT", "amount": "33.33", "splitIndex": 1, "splitTotal": 3 },
  { "method": "CREDIT", "amount": "33.33", "splitIndex": 2, "splitTotal": 3 },
  { "method": "CREDIT", "amount": "33.34", "splitIndex": 3, "splitTotal": 3 }
]
```
Helper `splitEvenly(total, parts)` disponível em `src/modules/pdv/pdv.rules.ts` para calcular parcelas no frontend.

**Mix de meios:**
```jsonc
"payments": [
  { "method": "PIX", "amount": "60.00" },
  { "method": "CASH", "amount": "40.00", "receivedAmount": "50.00" }
]
```

Schema do item de pagamento:
| Campo | Tipo | Obrigatório | Notas |
|---|---|---|---|
| `method` | `"CASH"` \| `"CREDIT"` \| `"DEBIT"` \| `"PIX"` | sim | |
| `amount` | string Decimal > 0 | sim | |
| `receivedAmount` | string Decimal | não | Apenas CASH; base do troco |
| `splitIndex` | int ≥ 1 | não | Índice da parcela (1-based) |
| `splitTotal` | int ≥ 1 | não | Total de parcelas |

**Regras:**
- Soma de todos os `amount` deve ser exatamente igual a `Order.total`.
- R3 idempotência: se pedido já pago, retorna `{ idempotent: true, payments: [...] }` sem criar duplicatas.
- Ao pagar: `Order.paymentStatus = PAID`, `Order.paidAt = now`.
- Entrada financeira INCOME criada automaticamente (categoria "Vendas").
- Se `Order.tableId` definido e nenhum outro pedido ativo não-pago na mesa: mesa volta a `FREE`.
- `CashSession.expectedBalance` incrementado pelo total pago.

Erros: 403 (RBAC), 404 (pedido ou sessão não encontrados), 409 (pedido cancelado/rascunho ou caixa fechado), 400 (soma inválida, troco negativo).
**RBAC**: OWNER, ADMIN, OPERATOR.

---

## Tipos de resposta

### DiningTable
```ts
{
  id: string
  organizationId: string
  number: number
  label: string | null
  capacity: number | null
  status: "FREE" | "OCCUPIED" | "RESERVED"
  createdAt: string
  updatedAt: string
}
```

### CashSession
```ts
{
  id: string
  organizationId: string
  openedById: string
  closedById: string | null
  status: "OPEN" | "CLOSED"
  openingBalance: string    // Decimal serializado como string
  expectedBalance: string
  closingBalance: string | null
  notes: string | null
  openedAt: string
  closedAt: string | null
  openedBy?: { id: string; name: string }
  closedBy?: { id: string; name: string } | null
}
```

### OrderPayment
```ts
{
  id: string
  organizationId: string
  orderId: string
  cashSessionId: string
  method: "CASH" | "CREDIT" | "DEBIT" | "PIX"
  amount: string
  receivedAmount: string | null
  changeAmount: string | null
  splitIndex: number | null
  splitTotal: number | null
  paidById: string
  paidAt: string
}
```

---

## Integração com createOrder

`createOrder` agora aceita `tableId` opcional:

```jsonc
{
  "command": "createOrder",
  "payload": {
    "type": "TABLE",
    "tableId": "table-id",    // opcional; marca mesa como OCCUPIED automaticamente
    "tableName": "Mesa 3",    // ainda aceito (retrocompatível)
    "items": [...]
  }
}
```

---

## Helpers disponíveis no frontend

```ts
// src/modules/pdv/pdv.rules.ts (importável em server components)
splitEvenly(total: Prisma.Decimal, parts: number): Prisma.Decimal[]
// Exemplo: splitEvenly(dec("100.00"), 3) → [33.33, 33.33, 33.34]
```
