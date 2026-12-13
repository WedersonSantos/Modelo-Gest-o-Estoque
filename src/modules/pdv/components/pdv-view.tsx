"use client";
import "./operational.css";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/shared/components/design-system";
import { Button } from "@/shared/components/ui/button";
import { currency } from "@/shared/components/display";
import { executeCommand } from "@/shared/components/command-form";
import { OfflinePdv } from "./offline-pdv";
import type { OfflineSnapshot } from "@/shared/lib/offline-queue";
import type { getOperationalData } from "../operational-query";

type Data = Awaited<ReturnType<typeof getOperationalData>>;
type Method = "CASH" | "CREDIT" | "DEBIT" | "PIX";
type Payment = { method: Method; amount: string; receivedAmount: string };
const methods: { value: Method; label: string }[] = [{ value: "CASH", label: "Dinheiro" }, { value: "CREDIT", label: "Crédito" }, { value: "DEBIT", label: "Débito" }, { value: "PIX", label: "PIX" }];
const cents = (value: string | number) => Math.round(Number(value) * 100);
const amount = (value: number) => (value / 100).toFixed(2);
export function OnlinePdvView({ data, initialTableId, initialOrderId }: { data: Data; initialTableId: string; initialOrderId: string }) {
  const router = useRouter();
  const [type, setType] = useState("TABLE");
  const [tableId, setTableId] = useState(initialTableId);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<{ menuItemId: string; quantity: number; notes: string }[]>([]);
  const [selectedOrder, setSelectedOrder] = useState(initialOrderId);
  const [paidOrderId,setPaidOrderId]=useState("");
  const [mode, setMode] = useState<"single" | "equal" | "custom">("single");
  const [parts, setParts] = useState(2);
  const [payments, setPayments] = useState<Payment[]>([{ method: "PIX", amount: "", receivedAmount: "" }]);
  const [cashSessionId, setCashSessionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const order = data.orders.find(o => o.id === selectedOrder);
  const total = cart.reduce((sum, line) => sum + cents(data.menu.find(i => i.id === line.menuItemId)?.price ?? 0) * line.quantity, 0);
  const orderCents = cents(order?.total ?? 0);
  const equalAmounts = parts < 1 || parts > 10 || !Number.isInteger(parts) ? [] : Array.from({ length: parts }, (_, index) => { const base = Math.round(orderCents / parts); return index === parts - 1 ? orderCents - base * (parts - 1) : base; });
  const visibleMenu = data.menu.filter(item => `${item.name} ${item.description ?? ""}`.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  useEffect(() => { if (!selectedOrder) return; let active = true; void fetch("/api/caixa").then(r => r.json()).then(d => { if (active) setCashSessionId(d.session?.id ?? ""); }).catch(() => { if (active) setCashSessionId(""); }); return () => { active = false; }; }, [selectedOrder]);
  function changeQuantity(id: string, delta: number) { setCart(current => { const line = current.find(i => i.menuItemId === id); if (!line && delta > 0) return [...current, { menuItemId: id, quantity: 1, notes: "" }]; return current.map(i => i.menuItemId === id ? { ...i, quantity: Math.min(999, i.quantity + delta) } : i).filter(i => i.quantity > 0); }); }
  async function sendOrder(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      if (!cart.length || (type === "TABLE" && !tableId)) throw new Error("Selecione uma mesa e pelo menos um item.");
      const created = await executeCommand("createOrder", { type, ...(type === "TABLE" ? { tableId } : {}), items: cart });
      try { await executeCommand("transitionOrder", { id: created.result.id, status: "SENT_TO_KITCHEN" }); setMessage(`Pedido #${created.result.number} enviado à cozinha.`); }
      catch (e) { setMessage(`Pedido #${created.result.number} criado em rascunho. Abra Pedidos para enviá-lo à cozinha.`); throw e; }
      setCart([]); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao criar pedido."); router.refresh(); }
    finally { setBusy(false); }
  }
  function updatePayment(index: number, patch: Partial<Payment>) { setPayments(current => Array.from({ length: Math.max(current.length, index + 1) }, (_, i) => i === index ? { ...(current[i] ?? { method: "PIX", amount: "", receivedAmount: "" }), ...patch } : current[i])); }
  async function pay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setMessage(""); setBusy(true);
    try {
      if (!order) throw new Error("Selecione um pedido aberto.");
      const active = mode === "equal" ? equalAmounts.map((value, index) => ({ ...(payments[index] ?? { method: "PIX" as Method, receivedAmount: "" }), amount: amount(value), splitIndex: index + 1, splitTotal: parts })) : mode === "single" ? [{ ...payments[0], amount: order.total }] : payments;
      if (!active.length || active.some(p => !p || !Number.isFinite(Number(p.amount)) || cents(p.amount) <= 0) || active.reduce((sum, p) => sum + cents(p.amount), 0) !== orderCents) throw new Error("A soma das parcelas deve corresponder exatamente ao total do pedido.");
      const payload = active.map(p => ({ method: p.method, amount: p.amount, ...(p.method === "CASH" ? { receivedAmount: p.receivedAmount } : {}), ...("splitIndex" in p ? { splitIndex: p.splitIndex, splitTotal: parts } : {}) }));
      if (active.some(p => p.method === "CASH" && (!p.receivedAmount || cents(p.receivedAmount) < cents(p.amount)))) throw new Error("Informe um valor recebido igual ou maior que a parcela em dinheiro.");
      const response = await executeCommand("payOrder", { orderId: order.id, cashSessionId, payments: payload });
      setMessage(response.result.idempotent ? "Este pedido já estava pago. Nenhum pagamento foi duplicado." : "Pagamento registrado. Pedido e mesa atualizados.");
      setPaidOrderId(order.id); setSelectedOrder(""); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha no pagamento."); }
    finally { setBusy(false); }
  }
  return <div className="operational-page"><PageHeader title="PDV ágil" description="Lance pedidos e receba pagamentos do atendimento." />
    {error && <p role="alert" className="form-error">{error}</p>}{message && <p role="status" className="form-success">{message}</p>}{paidOrderId&&<Button asChild variant="outline"><Link href={`/fiscal-saida?order=${encodeURIComponent(paidOrderId)}`}>Emitir NFC-e do pedido pago</Link></Button>}
    <div className="pdv-layout"><form className="operational-panel" onSubmit={sendOrder}><h2>Novo pedido</h2>
      <label className="field">Atendimento<select value={type} onChange={e => setType(e.target.value)}><option value="TABLE">Mesa</option><option value="TAKEAWAY">Balcão</option><option value="DELIVERY">Delivery</option></select></label>
      {type === "TABLE" && <label className="field">Mesa<select required value={tableId} onChange={e => setTableId(e.target.value)}><option value="">Selecione</option>{data.tables.map(t => <option key={t.id} value={t.id}>Mesa {t.number} · {t.label ?? "sem nome"}</option>)}</select></label>}
      <label className="field">Buscar no cardápio<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Nome ou descrição" /></label>
      <div className="pdv-menu">{visibleMenu.map(item => { const line = cart.find(i => i.menuItemId === item.id); return <div className="pdv-menu-item" key={item.id}><div><strong>{item.name}</strong><small>{item.description}</small><span>{currency(item.price)}</span></div><div className="quantity-controls"><Button type="button" variant="outline" aria-label={`Remover ${item.name}`} onClick={() => changeQuantity(item.id, -1)} disabled={!line}>−</Button><output>{line?.quantity ?? 0}</output><Button type="button" variant="outline" aria-label={`Adicionar ${item.name}`} onClick={() => changeQuantity(item.id, 1)}>+</Button></div></div>; })}</div>
      {cart.map(line => <label className="field" key={line.menuItemId}>Observação de preparo: {data.menu.find(i => i.id === line.menuItemId)?.name}<input maxLength={500} value={line.notes} onChange={e => setCart(current => current.map(i => i.menuItemId === line.menuItemId ? { ...i, notes: e.target.value } : i))} /></label>)}
      <div className="order-total"><span>Total</span><strong>{currency(amount(total))}</strong></div><Button type="submit" disabled={busy || !cart.length}>Enviar para cozinha</Button>
    </form><form className="operational-panel" onSubmit={pay}><h2>Pagamento e divisão</h2>
      <label className="field">Pedido aberto<select value={selectedOrder} onChange={e => { setSelectedOrder(e.target.value); setPayments([{ method: "PIX", amount: "", receivedAmount: "" }]); }}><option value="">Selecione</option>{data.orders.map(o => <option key={o.id} value={o.id}>#{o.number} · {currency(o.total)}{o.tableId ? ` · Mesa ${data.tables.find(t => t.id === o.tableId)?.number ?? ""}` : ""}</option>)}</select></label>
      {order && <><p>Total a receber: <strong>{currency(order.total)}</strong></p><p>{cashSessionId ? "Caixa aberto disponível para pagamento." : "Abra o caixa antes de receber o pedido."}</p>
        <label className="field">Divisão<select value={mode} onChange={e => { setMode(e.target.value as typeof mode); setPayments([{ method: "PIX", amount: "", receivedAmount: "" }]); }}><option value="single">Pagamento único</option><option value="equal">Igualitária</option><option value="custom">Valores customizados</option></select></label>
        {mode === "equal" && <label className="field">Pessoas<input type="number" min="2" max="10" value={parts} onChange={e => setParts(Number(e.target.value))} /></label>}
        {(mode === "equal" ? equalAmounts : mode === "single" ? [orderCents] : payments.map(p => cents(p.amount))).map((value, index) => { const p = payments[index] ?? { method: "PIX" as Method, amount: "", receivedAmount: "" }; return <div className="payment-line" key={index}><h3>Parcela {index + 1}</h3><label className="field">Meio<select value={p.method} onChange={e => updatePayment(index, { method: e.target.value as Method })}>{methods.map(m => <option value={m.value} key={m.value}>{m.label}</option>)}</select></label><label className="field">Valor (R$)<input type="number" min="0.01" step="0.01" required readOnly={mode !== "custom"} value={mode === "equal" ? amount(value) : mode === "single" ? order.total : p.amount} onChange={e => updatePayment(index, { amount: e.target.value })} /></label>{p.method === "CASH" && <label className="field">Recebido (R$)<input type="number" min={amount(value)} step="0.01" required value={p.receivedAmount} onChange={e => updatePayment(index, { receivedAmount: e.target.value })} />{p.receivedAmount && <small>Troco: {currency(amount(Math.max(0, cents(p.receivedAmount) - value)))}</small>}</label>}</div>; })}
        {mode === "custom" && <Button type="button" variant="outline" disabled={payments.length >= 10} onClick={() => setPayments([...payments, { method: "PIX", amount: "", receivedAmount: "" }])}>Adicionar meio de pagamento</Button>}
        {mode === "custom" && <p className={payments.reduce((sum, p) => sum + cents(p.amount), 0) === orderCents ? "form-success" : "form-error"}>Soma: {currency(amount(payments.reduce((sum, p) => sum + cents(p.amount), 0)))} de {currency(order.total)}</p>}
        <Button type="submit" disabled={busy || !cashSessionId}>Confirmar pagamento</Button></>}
    </form></div>
  </div>;
}

export function PdvView({ data, organizationId, snapshot, initialTableId, initialOrderId }: { data: Data; organizationId: string; snapshot: OfflineSnapshot; initialTableId: string; initialOrderId: string }) {
  return <OfflinePdv organizationId={organizationId} snapshot={snapshot}><OnlinePdvView data={data} initialTableId={initialTableId} initialOrderId={initialOrderId} /></OfflinePdv>;
}
