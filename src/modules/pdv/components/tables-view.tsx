"use client";
import "./operational.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/shared/components/design-system";
import { Button } from "@/shared/components/ui/button";
import { currency } from "@/shared/components/display";
import { executeCommand } from "@/shared/components/command-form";
import type { getOperationalData } from "../operational-query";

type Data = Awaited<ReturnType<typeof getOperationalData>>;
const statusLabels = { FREE: "Livre", OCCUPIED: "Ocupada", RESERVED: "Reservada" };
export function TablesView({ data }: { data: Data }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Data["tables"][number] | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const manager = data.role === "OWNER" || data.role === "ADMIN";
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true); setError(""); setMessage("");
    try {
      await executeCommand("saveTable", { ...(editing ? { id: editing.id } : {}), number: Number(form.get("number")), label: String(form.get("label") ?? ""), ...(form.get("capacity") ? { capacity: Number(form.get("capacity")) } : {}) });
      setEditing(null); setCreating(false); setMessage("Mesa salva."); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao salvar mesa."); }
    finally { setBusy(false); }
  }
  async function changeStatus(id: string, status: keyof typeof statusLabels) {
    setBusy(true); setError(""); setMessage("");
    try { await executeCommand("updateTableStatus", { id, status }); setMessage("Status atualizado."); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Falha ao atualizar mesa."); }
    finally { setBusy(false); }
  }
  return <div className="operational-page"><PageHeader title="Mapa de mesas" description="Acompanhe ocupação e pedidos em atendimento." actions={manager ? <Button onClick={() => { setEditing(null); setCreating(true); }}>Nova mesa</Button> : undefined} />
    {error && <p role="alert" className="form-error">{error}</p>}{message && <p role="status" className="form-success">{message}</p>}
    {manager && (creating || editing) && <form className="operational-panel operational-form" onSubmit={save}>
      <h2>{editing ? `Editar mesa ${editing.number}` : "Nova mesa"}</h2>
      <label className="field">Número<input name="number" type="number" min="1" max="9999" required defaultValue={editing?.number} /></label>
      <label className="field">Nome opcional<input name="label" maxLength={60} defaultValue={editing?.label ?? ""} /></label>
      <label className="field">Capacidade<input name="capacity" type="number" min="1" max="100" defaultValue={editing?.capacity ?? ""} /></label>
      <div className="operational-actions"><Button disabled={busy} type="submit">Salvar mesa</Button><Button type="button" variant="outline" onClick={() => { setEditing(null); setCreating(false); }}>Cancelar</Button></div>
    </form>}
    <div className="table-map">{data.tables.map(table => { const orders = data.orders.filter(o => o.tableId === table.id); return <article className="operational-panel table-card" key={table.id}>
      <header><h2>Mesa {table.number}</h2><span className={`table-status table-status-${table.status.toLowerCase()}`}>{statusLabels[table.status]}</span></header>
      {table.label && <p>{table.label}</p>}<p>{table.capacity ? `${table.capacity} lugares` : "Capacidade não informada"}</p>
      <strong>{orders.length} {orders.length === 1 ? "pedido aberto" : "pedidos abertos"}</strong>
      {orders.map(o => <div className="table-order" key={o.id}><span>#{o.number} · {currency(o.total)}</span><Link href={`/pdv?orderId=${encodeURIComponent(o.id)}`}>Pagamento</Link></div>)}
      <div className="operational-actions"><Link className="button" href={`/pdv?tableId=${encodeURIComponent(table.id)}`}>Lançar pedido</Link>{manager && <Button variant="outline" onClick={() => { setEditing(table); setCreating(false); }}>Editar</Button>}</div>
      <label className="field">Status<select aria-label={`Status da mesa ${table.number}`} value={table.status} disabled={busy} onChange={e => void changeStatus(table.id, e.target.value as keyof typeof statusLabels)}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </article>; })}</div>
    {!data.tables.length && <p className="operational-panel">Nenhuma mesa cadastrada.</p>}
  </div>;
}
