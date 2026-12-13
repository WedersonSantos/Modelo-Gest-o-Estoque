"use client";
import "./operational.css";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/shared/components/design-system";
import { Button } from "@/shared/components/ui/button";
import { currency } from "@/shared/components/display";
import { executeCommand } from "@/shared/components/command-form";

type Session = { id: string; status: "OPEN" | "CLOSED"; openingBalance: string; expectedBalance: string; closingBalance: string | null; openedAt: string; payments?: { id: string; method: string; amount: string; paidAt: string }[] };
export function CashView() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [history, setHistory] = useState<Session[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loaded, setLoaded] = useState(false);
  async function load() {
    try {
      const [currentResponse, historyResponse, paymentsResponse] = await Promise.all([fetch("/api/caixa"), fetch("/api/caixa?history=1"), fetch("/api/caixa/pagamentos")]);
      const current = await currentResponse.json();
      if (!currentResponse.ok) throw new Error(current.error ?? "Falha ao consultar caixa.");
      const payments = paymentsResponse.ok ? await paymentsResponse.json() : [];
      setSession(current.session ? { ...current.session, payments } : null);
      if (historyResponse.ok) setHistory(await historyResponse.json());
      else if (historyResponse.status !== 403) { const result = await historyResponse.json(); throw new Error(result.error ?? "Falha ao consultar histórico."); }
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao consultar caixa."); }
    finally { setLoaded(true); }
  }
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, []);
  async function submit(e: FormEvent<HTMLFormElement>, command: "openCashSession" | "closeCashSession") {
    e.preventDefault(); const form = new FormData(e.currentTarget); setBusy(true); setError(""); setMessage("");
    try {
      await executeCommand(command, { [command === "openCashSession" ? "openingBalance" : "closingBalance"]: String(form.get("balance")), notes: String(form.get("notes") ?? "") });
      setMessage(command === "openCashSession" ? "Caixa aberto." : "Caixa fechado."); await load(); router.refresh();
    } catch (e) { const detail = e instanceof Error ? e.message : "Falha ao atualizar caixa."; setError(detail.includes("pedido") ? `Fechamento bloqueado: existem pedidos abertos ou não pagos. ${detail}` : detail); }
    finally { setBusy(false); }
  }
  return <div className="operational-page"><PageHeader title="Caixa" description="Abertura, recebimentos e fechamento do turno." />
    {error && <p role="alert" className="form-error">{error}</p>}{message && <p role="status" className="form-success">{message}</p>}
    {!loaded ? <p>Carregando caixa…</p> : session ? <div className="operational-panel"><h2>Sessão aberta</h2><div className="cash-metrics"><p>Saldo inicial<strong>{currency(session.openingBalance)}</strong></p><p>Saldo esperado<strong>{currency(session.expectedBalance)}</strong></p><p>Pagamentos registrados<strong>{session.payments?.length ?? 0}</strong></p></div>
      {session.payments?.length ? <ul className="cash-payments">{session.payments.map(p => <li key={p.id}>{p.method} · {currency(p.amount)} · {new Date(p.paidAt).toLocaleString("pt-BR")}</li>)}</ul> : <p>Sem pagamentos registrados nesta sessão.</p>}
      <form className="operational-form" onSubmit={e => void submit(e, "closeCashSession")}><h3>Fechar caixa</h3><label className="field">Saldo contado (R$)<input name="balance" type="number" min="0" step="0.01" required /></label><label className="field">Observações<textarea name="notes" maxLength={500} /></label><Button type="submit" disabled={busy} onClick={e => { if (!window.confirm("Confirmar fechamento do caixa?")) e.preventDefault(); }}>Confirmar fechamento</Button></form>
    </div> : <form className="operational-panel operational-form" onSubmit={e => void submit(e, "openCashSession")}><h2>Abrir caixa</h2><label className="field">Saldo inicial (R$)<input name="balance" type="number" min="0" step="0.01" required /></label><label className="field">Observações<textarea name="notes" maxLength={500} /></label><Button type="submit" disabled={busy}>Abrir caixa</Button></form>}
    <section className="operational-panel"><h2>Histórico</h2>{history.length ? <div className="cash-history">{history.map(s => <article key={s.id}><strong>{s.status === "OPEN" ? "Aberto" : "Fechado"} · {new Date(s.openedAt).toLocaleString("pt-BR")}</strong><span>Inicial: {currency(s.openingBalance)} · Esperado: {currency(s.expectedBalance)}{s.closingBalance != null ? ` · Contado: ${currency(s.closingBalance)}` : ""}</span></article>)}</div> : <p>Sem sessões no histórico ou acesso restrito ao gestor.</p>}</section>
  </div>;
}
