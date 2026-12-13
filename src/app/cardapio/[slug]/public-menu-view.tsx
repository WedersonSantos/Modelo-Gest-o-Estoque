"use client";
import { useMemo, useState } from "react";
import type { PublicMenuResult } from "@/modules/menu-public/menu-public.service";
import "./public-menu.css";

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function PublicMenuView({ menu }: { menu: PublicMenuResult }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const categories = useMemo(() => [...new Set(menu.items.map(item => item.category).filter((value): value is string => Boolean(value)))], [menu.items]);
  const items = menu.items.filter(item => (!category || item.category === category) && item.name.toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")));
  return <main className="public-menu"><header className="public-menu-hero"><span className="public-menu-brand">Passa Prato</span><p>Cardápio digital</p><h1>{menu.restaurantName}</h1><span>Escolha o que dá vontade de comer hoje.</span></header><section className="public-menu-content" aria-label="Itens do cardápio"><div className="public-menu-filters"><label>Buscar prato<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Digite o nome do prato" /></label><label>Categoria<select value={category} onChange={event => setCategory(event.target.value)}><option value="">Todas as categorias</option>{categories.map(value => <option key={value}>{value}</option>)}</select></label></div><p className="public-menu-count">{items.length} {items.length === 1 ? "item" : "itens"}</p><div className="public-menu-grid">{items.map(item => <article key={item.id} className="public-menu-item"><div><span className="public-menu-category">{item.category || "Cardápio"}</span><h2>{item.name}</h2>{item.description && <p>{item.description}</p>}</div><footer><strong>{money.format(Number(item.price))}</strong><span className={item.available ? "available" : "unavailable"}>{item.available ? "Disponível" : "Indisponível"}</span></footer></article>)}</div>{items.length === 0 && <p className="public-menu-empty">Nenhum prato encontrado.</p>}</section><footer className="public-menu-footer">Cardápio de {menu.restaurantName} · Passa Prato</footer></main>;
}
