'use client'
import './landing.css'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import {
  AlarmClock, ArrowRight, Banknote, BellRing, ChefHat, CircleCheck,
  ClipboardPlus, CookingPot, CreditCard, QrCode, ReceiptText,
  Smartphone, Utensils,
} from 'lucide-react'

const stages = [
  { label: 'Mesa aberta', icon: Utensils, tone: 'gray', message: 'Crie um pedido para a Mesa 04.' },
  { label: 'Novo', icon: ClipboardPlus, tone: 'blue', message: 'Pedido enviado à cozinha.' },
  { label: 'Em preparo', icon: CookingPot, tone: 'orange', message: 'A cozinha começou o preparo.' },
  { label: 'Pronto', icon: Utensils, tone: 'green', message: 'Retire o prato no balcão.' },
  { label: 'Atrasado', icon: AlarmClock, tone: 'red', message: 'O prato aguarda retirada há 5 minutos.' },
  { label: 'Aviso ao garçom', icon: BellRing, tone: 'red', message: 'Mesa 04 aguardando! Leve o prato agora.' },
  { label: 'Finalizado', icon: CircleCheck, tone: 'gray', message: 'Prato servido e pagamento confirmado.' },
  { label: 'Caixa e estoque', icon: ReceiptText, tone: 'green', message: 'Caixa + R$ 48,00 · Estoque − 1 porção' },
]

function KitchenDemo() {
  const [step, setStep] = useState(0)
  const running = step > 0 && step < stages.length - 1
  useEffect(() => {
    if (!running) return
    const timer = window.setTimeout(() => setStep(step + 1), 2400)
    return () => window.clearTimeout(timer)
  }, [step, running])

  const { label, icon: Icon, tone, message } = stages[step]
  return (
    <section id="kds-pdv" className="lp-pp__demo" aria-label="Demonstração do pedido">
      <div className="lp-pp__devices">
        <div className="lp-pp__tablet">
          <h2><ChefHat aria-hidden /> Cozinha · KDS</h2>
          <div className="lp-pp__ticket">
            <svg viewBox="0 0 160 160" width="144" aria-hidden="true">
              <circle cx="80" cy="83" r="76" fill="#dde4de" />
              <circle cx="80" cy="79" r="76" fill="white" stroke="#d5dfd6" />
              <circle cx="80" cy="79" r="60" fill="#faf7ed" stroke="#e9e6da" />
              <path fill="#f4ce79" d="M38 65Q23 47 51 37T91 49Q103 70 77 77T38 65" />
              <g transform="rotate(-32 80 80)">
                <rect x="35" y="57" width="91" height="58" rx="27" fill="#853c20" stroke="#592918" strokeWidth="4" />
                <path d="M49 70v29m16-35v43m16-43v43m16-43v43m16-37v29" stroke="#cf7843" strokeWidth="5" strokeLinecap="round" />
              </g>
              <path fill="#43803d" d="M94 119Q92 89 126 98Q119 118 94 119Q66 126 60 111Q80 99 94 119" />
              <circle cx="110" cy="118" r="11" fill="#cf4325" />
              <circle cx="126" cy="103" r="9" fill="#ef6735" />
            </svg>
            <div>
              <strong>Mesa 04</strong>
              <p>1 × Filé ao poivre</p>
              <small>Ao ponto · Purê rústico</small>
              <span className="lp-pp__state" data-tone={tone}><Icon aria-hidden /> {label}</span>
            </div>
          </div>
          <ol aria-label="Etapas do pedido">
            {stages.slice(1).map(({ label, icon: Symbol, tone }, index) => (
              <li key={label} data-tone={tone} aria-current={step === index + 1 ? 'step' : undefined}>
                <Symbol size={16} aria-hidden /> {label}
              </li>
            ))}
          </ol>
        </div>
        <div className="lp-pp__phone">
          <Smartphone aria-hidden />
          <strong>Garçom</strong>
          <div role="status" aria-atomic="true">
            <Icon aria-hidden size={28} />
            <b>{label}</b>
            <p>{message}</p>
          </div>
          <small>Salão · Mesa 04</small>
        </div>
      </div>
      <button id="simulate-order" className="lp-pp__btn-primary" type="button"
        aria-disabled={running} onClick={() => { if (!running) setStep(1) }}>
        {running ? 'Simulando pedido…' : 'Simular pedido'}
      </button>
    </section>
  )
}

function scrollToKDS() {
  document.getElementById('simulate-order')?.focus({ preventScroll: true })
  document.getElementById('kds-pdv')?.scrollIntoView({ block: 'center' })
}

export default function LandingPP() {
  return (
    <div id="inicio" className="lp-pp">
      <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
      {/* NAV */}
      <header className="lp-pp__nav">
        <div className="lp-pp__container lp-pp__nav-inner">
          <div className="lp-pp__nav-left">
            <a href="#inicio" className="lp-pp__logo" aria-label="Passa Prato — início">
              <Image src="/PassaPrato.svg" alt="Passa Prato" width={142} height={32} unoptimized />
            </a>
            <a href="#ecossistema" className="lp-pp__breadcrumb">← Ecossistema Ponto Fixo</a>
          </div>

          <nav className="lp-pp__nav-links" aria-label="Navegação principal">
            <a href="#funcionalidades" className="lp-pp__nav-link">Funcionalidades</a>
            <a href="#como-funciona" className="lp-pp__nav-link">Como funciona</a>
            <a href="#kds-pdv" className="lp-pp__nav-link">KDS &amp; PDV</a>
          </nav>

          <button type="button" className="lp-pp__btn-primary" onClick={scrollToKDS}>
            Ver demonstração
          </button>
        </div>
      </header>

      <main id="conteudo" tabIndex={-1} style={{ flex: 1 }}>
        {/* HERO */}
        <section className="lp-pp__hero">
          <div className="lp-pp__container lp-pp__hero-inner">
            <span className="lp-pp__status-badge" role="status">
              <span className="lp-pp__status-dot" aria-hidden="true" />
              EM DESENVOLVIMENTO · FOOD SERVICE
            </span>

            <h1 className="lp-pp__hero-title">Sua cozinha no ritmo do salão.</h1>

            <p className="lp-pp__hero-sub">
              Do pedido na mesa ao fechamento do caixa: PDV ágil, cardápio QR Code e monitor de cozinha (KDS) sincronizados em tempo real.
            </p>

            <div className="lp-pp__hero-actions">
              <button type="button" className="lp-pp__btn-primary" onClick={scrollToKDS}>
                Ver demonstração
              </button>
              <Link prefetch={false} href="/dashboard" className="lp-pp__btn-secondary">Entrar no sistema</Link>
            </div>

            <KitchenDemo />
          </div>
        </section>

        {/* FEATURES */}
        <section id="funcionalidades" className="lp-pp__features">
          <div className="lp-pp__container">
            <div className="lp-pp__section-head">
              <span className="lp-pp__section-label">Funcionalidades</span>
              <h2 className="lp-pp__section-title">
                Tudo o que o salão e a cozinha precisam para operar sem atrito
              </h2>
            </div>

            <div className="lp-pp__bento">
              <div className="lp-pp__bento-row lp-pp__bento-row--7-5">
                <article className="lp-pp__feature-card">
                  <div className="lp-pp__feature-card-top">
                    <div className="lp-pp__feature-icon-wrap">
                      <span className="lp-pp__feature-icon">
                        <CookingPot aria-hidden />
                      </span>
                      <h3>Monitor de Cozinha (KDS)</h3>
                    </div>
                    <p>Pedidos chegam na tela da cozinha no segundo em que são lançados, eliminando comandas de papel e atrasos.</p>
                  </div>
                  <div className="lp-pp__mini-ui">
                    <div className="lp-pp__mini-kds">
                      <div className="lp-pp__mini-kds-cell lp-pp__mini-kds-cell--normal">
                        <span className="lp-pp__mini-label">Mesa 04</span>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--pp-lime)' }} aria-hidden="true" />
                      </div>
                      <div className="lp-pp__mini-kds-cell lp-pp__mini-kds-cell--warn">
                        <span className="lp-pp__mini-label lp-pp__mini-label--warn">Mesa 09</span>
                        <span className="lp-pp__mini-label lp-pp__mini-label--warn" style={{ fontVariantNumeric: 'tabular-nums' }}>07m</span>
                      </div>
                      <div className="lp-pp__mini-kds-cell lp-pp__mini-kds-cell--ok">
                        <span className="lp-pp__mini-label lp-pp__mini-label--ok">Mesa 02</span>
                        <span className="lp-pp__mini-label lp-pp__mini-label--ok">Pronto</span>
                      </div>
                    </div>
                  </div>
                </article>

                <article className="lp-pp__feature-card">
                  <div className="lp-pp__feature-card-top">
                    <div className="lp-pp__feature-icon-wrap">
                      <span className="lp-pp__feature-icon">
                        <CreditCard aria-hidden />
                      </span>
                      <h3>Balcão &amp; Mesas Ágeis</h3>
                    </div>
                    <p>Abertura, transferência e fechamento de conta com divisão de pagamento em poucos toques.</p>
                  </div>
                  <div className="lp-pp__mini-ui">
                    <div className="lp-pp__mini-row">
                      <span className="lp-pp__pill lp-pp__pill--outline">Mesa 04 → Mesa 06</span>
                      <span className="lp-pp__pill lp-pp__pill--accent">Dividir conta</span>
                    </div>
                  </div>
                </article>
              </div>

              <div className="lp-pp__bento-row lp-pp__bento-row--3-4-5">
                <article className="lp-pp__feature-card lp-pp__feature-card-sm">
                  <div className="lp-pp__feature-card-top">
                    <div className="lp-pp__feature-icon-wrap">
                      <span className="lp-pp__feature-icon">
                        <QrCode aria-hidden />
                      </span>
                      <h3>Cardápio QR Code na Mesa</h3>
                    </div>
                    <p>O cliente escaneia, escolhe e envia o pedido direto para a produção.</p>
                  </div>
                  <div className="lp-pp__mini-ui">
                    <div className="lp-pp__mini-row">
                      <span className="lp-pp__mini-label">Autoatendimento</span>
                      <Smartphone aria-hidden />
                    </div>
                  </div>
                </article>

                <article className="lp-pp__feature-card lp-pp__feature-card-sm">
                  <div className="lp-pp__feature-card-top">
                    <div className="lp-pp__feature-icon-wrap">
                      <span className="lp-pp__feature-icon">
                        <ReceiptText aria-hidden />
                      </span>
                      <h3>Ficha Técnica &amp; CMV</h3>
                    </div>
                    <p>Controle exato de insumos, rendimento por prato e margem real.</p>
                  </div>
                  <div className="lp-pp__mini-ui">
                    <div className="lp-pp__mini-row">
                      <span className="lp-pp__mini-label" style={{ color: 'var(--pp-on-surface-variant)' }}>Insumos · Rendimento</span>
                      <span className="lp-pp__mini-label lp-pp__mini-label--ok">Baixa automática</span>
                    </div>
                  </div>
                </article>

                <article className="lp-pp__feature-card lp-pp__feature-card-sm">
                  <div className="lp-pp__feature-card-top">
                    <div className="lp-pp__feature-icon-wrap">
                      <span className="lp-pp__feature-icon">
                        <Banknote aria-hidden />
                      </span>
                      <h3>Caixa &amp; DRE Integrado</h3>
                    </div>
                    <p>Fechamento de turno cego, conciliação por forma de pagamento e integração nativa com o Ponto Fixo ERP.</p>
                  </div>
                  <div className="lp-pp__mini-ui">
                    <div className="lp-pp__mini-row">
                      <span className="lp-pp__pill lp-pp__pill--outline">Pix · Crédito · Débito</span>
                      <span className="lp-pp__pill lp-pp__pill--accent">Ponto Fixo ERP</span>
                    </div>
                  </div>
                </article>
              </div>
            </div>
          </div>
        </section>

        {/* STEPS */}
        <section id="como-funciona" className="lp-pp__steps">
          <div className="lp-pp__container">
            <div className="lp-pp__section-head">
              <span className="lp-pp__section-label">Como funciona</span>
              <h2 className="lp-pp__section-title">Fluxo operacional conectado do início ao fim</h2>
            </div>

            <div className="lp-pp__steps-grid">
              <div className="lp-pp__step-card">
                <div className="lp-pp__step-card-top">
                  <span className="lp-pp__step-num">01</span>
                  <ArrowRight className="lp-pp__step-icon" aria-hidden />
                </div>
                <h3>Pedido na mesa ou balcão</h3>
                <p>O garçom lança no PDV ou o cliente envia direto pelo Cardápio QR Code.</p>
              </div>
              <div className="lp-pp__step-card">
                <div className="lp-pp__step-card-top">
                  <span className="lp-pp__step-num">02</span>
                  <ArrowRight className="lp-pp__step-icon" aria-hidden />
                </div>
                <h3>Produção instantânea no KDS</h3>
                <p>A cozinha acompanha o preparo por praça com cronômetro e alertas visuais.</p>
              </div>
              <div className="lp-pp__step-card">
                <div className="lp-pp__step-card-top">
                  <span className="lp-pp__step-num">03</span>
                  <CircleCheck className="lp-pp__step-icon" aria-hidden />
                </div>
                <h3>Fechamento de caixa e baixa de estoque</h3>
                <p>Turno conciliado, estoque atualizado pela ficha técnica e DRE sincronizado.</p>
              </div>
            </div>
          </div>
        </section>

        {/* WAITLIST */}
        <section className="lp-pp__waitlist">
          <div className="lp-pp__container">
            <div className="lp-pp__waitlist-panel">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
                <span className="lp-pp__waitlist-badge">
                  <span className="lp-pp__status-dot" aria-hidden="true" />
                  Em desenvolvimento · Food Service
                </span>
                <h2 className="lp-pp__waitlist-title">Seja avisado quando o Passa Prato lançar</h2>
              </div>
              <form onSubmit={(e) => e.preventDefault()} className="lp-pp__waitlist-form">
                <input
                  id="pp-waitlist-email"
                  aria-label="Seu e-mail"
                  type="email"
                  inputMode="email"
                  placeholder="seu@restaurante.com.br"
                  className="lp-pp__waitlist-input"
                />
                <button type="submit" className="lp-pp__waitlist-submit">
                  Entrar na lista
                </button>
              </form>
            </div>
          </div>
        </section>
        <section id="lgpd" tabIndex={-1} className="lp-pp__container lp-pp__privacy">
          <h2>Privacidade e LGPD</h2>
          <p>A demonstração usa um pedido fictício e roda no seu navegador.
            Nenhum pedido é enviado ao restaurante. A lista de espera ainda está
            em desenvolvimento e o formulário não envia seu e-mail.</p>
        </section>
      </main>

      {/* FOOTER */}
      <footer id="ecossistema" className="lp-pp__footer">
        <div className="lp-pp__container lp-pp__footer-inner">
          <p className="lp-pp__footer-copy">Passa Prato · Um produto da Ponto Fixo</p>
          <div className="lp-pp__footer-links">
            <a href="https://pontofixoapp.com.br" rel="noopener noreferrer" className="lp-pp__footer-link">Ponto Fixo ERP</a>
            <a href="https://visagix.wedersonsantos2004.workers.dev" rel="noopener noreferrer" className="lp-pp__footer-link">UpCut</a>
            <a href="#lgpd" className="lp-pp__footer-link lp-pp__footer-link--accent">Privacidade e LGPD</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
