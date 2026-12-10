'use client'
import './landing.css'

const LOGO_SVG = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCIgcm9sZT0iaW1nIiBhcmlhLWxhYmVsPSJQYXNzYSBQcmF0byI+CiAgPHRpdGxlPlBhc3NhIFByYXRvPC90aXRsZT4KICA8cmVjdCB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHJ4PSIxNCIgZmlsbD0iIzBCMzMyNCIvPgogIDxwYXRoIGQ9Ik0xMiA0NVYxN0g1MlYzOUg0OFYyMUgxNlY0NVoiIGZpbGw9IiNGNkY3RjUiLz4KICA8cmVjdCB4PSI4IiB5PSI0NSIgd2lkdGg9IjQ4IiBoZWlnaHQ9IjQuNSIgcng9IjEiIGZpbGw9IiNGNkY3RjUiLz4KICA8Y2lyY2xlIGN4PSIzOCIgY3k9IjI2LjUiIHI9IjIuMiIgZmlsbD0iI0Y2RjdGNSIvPgogIDxwYXRoIGQ9Ik0yOC41IDM3LjVBOS41IDkuNSAwIDAgMSA0Ny41IDM3LjVaIiBmaWxsPSIjRjZGN0Y1Ii8+CiAgPHBhdGggZD0iTTI0IDM5LjVINTFMNDguNSA0Mi41SDI2LjVaIiBmaWxsPSIjRjZGN0Y1Ii8+CiAgPHBvbHlnb24gcG9pbnRzPSIyMCwyOS41IDI3LjUsMjkuNSAyNi4yLDMyIDE4LjcsMzIiIGZpbGw9IiM4NENDMTYiLz4KICA8cG9seWdvbiBwb2ludHM9IjE3LDM0IDI2LDM0IDI0LjcsMzYuNSAxNS43LDM2LjUiIGZpbGw9IiM4NENDMTYiLz4KPC9zdmc+Cg=='

function scrollToKDS() {
  document.getElementById('kds-pdv')?.scrollIntoView({ behavior: 'smooth' })
}

export default function LandingPP() {
  return (
    <div className="lp-pp">
      {/* NAV */}
      <header className="lp-pp__nav">
        <div className="lp-pp__container lp-pp__nav-inner">
          <div className="lp-pp__nav-left">
            <a href="#" className="lp-pp__logo" aria-label="Passa Prato — início">
              <img src={LOGO_SVG} alt="" width={32} height={32} />
              <span>Passa Prato</span>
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

      <main style={{ flex: 1 }}>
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
              <a href="/dashboard" className="lp-pp__btn-secondary">Entrar no sistema</a>
            </div>

            {/* KDS MOCKUP */}
            <div id="kds-pdv" className="lp-pp__kds">
              <div className="lp-pp__kds-topbar">
                <div className="lp-pp__kds-topbar-left">
                  <div className="lp-pp__kds-title">
                    <span className="lp-pp__kds-dot" aria-hidden="true" />
                    Passa Prato KDS &amp; PDV
                  </div>
                  <div className="lp-pp__kds-stations">
                    <span className="lp-pp__kds-station-active">Cozinha Quente</span>
                    <span className="lp-pp__kds-station-sep" aria-hidden="true">·</span>
                    <span className="lp-pp__kds-station-inactive">Bar &amp; Copa</span>
                  </div>
                </div>
                <div className="lp-pp__kds-topbar-right">
                  <span className="lp-pp__kds-count">5 pedidos ativos</span>
                  <span className="lp-pp__kds-sync">Sincronizado</span>
                </div>
              </div>

              <div className="lp-pp__kds-body">
                {/* 3 KDS columns */}
                <div className="lp-pp__kds-columns">
                  {/* Col 1: Novos */}
                  <div className="lp-pp__kds-col">
                    <div className="lp-pp__kds-col-header">
                      <span className="lp-pp__kds-col-title">Novos Pedidos</span>
                      <span className="lp-pp__kds-col-badge lp-pp__kds-col-badge--new">2</span>
                    </div>
                    <div className="lp-pp__order lp-pp__order--normal">
                      <div className="lp-pp__order-row">
                        <span className="lp-pp__order-table">Mesa 04</span>
                        <span className="lp-pp__order-timer lp-pp__order-timer--new">01:12</span>
                      </div>
                      <ul className="lp-pp__order-items">
                        <li>2x Filé ao Poivre <span>· Ao ponto</span></li>
                        <li>1x Purê Rústico</li>
                      </ul>
                      <div className="lp-pp__order-tags">
                        <span className="lp-pp__order-tag">Salão</span>
                      </div>
                    </div>
                    <div className="lp-pp__order lp-pp__order--normal">
                      <div className="lp-pp__order-row">
                        <span className="lp-pp__order-table">Balcão #12</span>
                        <span className="lp-pp__order-timer lp-pp__order-timer--normal">02:45</span>
                      </div>
                      <ul className="lp-pp__order-items">
                        <li>1x Burger Artesanal <span>· Sem cebola</span></li>
                        <li>1x Fritas da Casa</li>
                      </ul>
                      <div className="lp-pp__order-tags">
                        <span className="lp-pp__order-tag">QR Code</span>
                      </div>
                    </div>
                  </div>

                  {/* Col 2: Em Preparo */}
                  <div className="lp-pp__kds-col">
                    <div className="lp-pp__kds-col-header">
                      <span className="lp-pp__kds-col-title">Em Preparo</span>
                      <span className="lp-pp__kds-col-badge lp-pp__kds-col-badge--prep">2</span>
                    </div>
                    <div className="lp-pp__order lp-pp__order--warning">
                      <div className="lp-pp__order-row">
                        <span className="lp-pp__order-table">Mesa 09</span>
                        <span className="lp-pp__order-timer lp-pp__order-timer--warning">07:30</span>
                      </div>
                      <ul className="lp-pp__order-items lp-pp__order-items--warning">
                        <li>1x Risoto de Funghi</li>
                        <li>1x Salada de Folhas</li>
                      </ul>
                      <div className="lp-pp__order-tags">
                        <span className="lp-pp__order-tag lp-pp__order-tag--warning">Em produção</span>
                      </div>
                    </div>
                    <div className="lp-pp__order lp-pp__order--critical">
                      <div className="lp-pp__order-row">
                        <span className="lp-pp__order-table">Delivery #07</span>
                        <span className="lp-pp__order-timer lp-pp__order-timer--critical">14:20</span>
                      </div>
                      <ul className="lp-pp__order-items lp-pp__order-items--critical">
                        <li>2x Massa Fresca Ragu</li>
                        <li>2x Focaccia Alecrim</li>
                      </ul>
                      <div className="lp-pp__order-tags">
                        <span className="lp-pp__order-tag lp-pp__order-tag--critical">Prioridade</span>
                      </div>
                    </div>
                  </div>

                  {/* Col 3: Pronto */}
                  <div className="lp-pp__kds-col">
                    <div className="lp-pp__kds-col-header">
                      <span className="lp-pp__kds-col-title">Pronto para Entrega</span>
                      <span className="lp-pp__kds-col-badge lp-pp__kds-col-badge--ready">1</span>
                    </div>
                    <div className="lp-pp__order lp-pp__order--success">
                      <div className="lp-pp__order-row">
                        <span className="lp-pp__order-table">Mesa 02</span>
                        <span className="lp-pp__order-timer lp-pp__order-timer--ready">Pronto</span>
                      </div>
                      <ul className="lp-pp__order-items lp-pp__order-items--success">
                        <li>2x Peixe Grelhado</li>
                        <li>1x Legumes na Brasa</li>
                      </ul>
                      <div className="lp-pp__order-tags">
                        <span className="lp-pp__order-tag lp-pp__order-tag--success">Passa-prato #2</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Table map */}
                <aside className="lp-pp__table-map">
                  <div>
                    <div className="lp-pp__table-map-header">
                      <span className="lp-pp__table-map-title">Mapa do Salão</span>
                      <span className="material-symbols-outlined" style={{ color: 'var(--pp-success)' }} aria-hidden="true">table_restaurant</span>
                    </div>
                    <div className="lp-pp__table-grid" style={{ marginTop: 8 }}>
                      <div className="lp-pp__table-cell lp-pp__table-cell--free">
                        <span className="lp-pp__table-name">Mesa 01</span>
                        <span className="lp-pp__table-status lp-pp__table-status--free">Livre</span>
                      </div>
                      <div className="lp-pp__table-cell lp-pp__table-cell--ready">
                        <span className="lp-pp__table-name">Mesa 02</span>
                        <span className="lp-pp__table-status lp-pp__table-status--ready">Pronta</span>
                      </div>
                      <div className="lp-pp__table-cell lp-pp__table-cell--new">
                        <span className="lp-pp__table-name">Mesa 04</span>
                        <span className="lp-pp__table-status lp-pp__table-status--new">Novo</span>
                      </div>
                      <div className="lp-pp__table-cell lp-pp__table-cell--prep">
                        <span className="lp-pp__table-name">Mesa 09</span>
                        <span className="lp-pp__table-status lp-pp__table-status--prep">Preparo</span>
                      </div>
                      <div className="lp-pp__table-cell lp-pp__table-cell--free">
                        <span className="lp-pp__table-name">Mesa 11</span>
                        <span className="lp-pp__table-status lp-pp__table-status--free">Livre</span>
                      </div>
                      <div className="lp-pp__table-cell lp-pp__table-cell--new">
                        <span className="lp-pp__table-name">Balcão</span>
                        <span className="lp-pp__table-status lp-pp__table-status--new">Ativo</span>
                      </div>
                    </div>
                  </div>
                  <div className="lp-pp__occupancy">
                    <span className="lp-pp__occupancy-label">Ocupação</span>
                    <span className="lp-pp__occupancy-value">4 / 6 mesas</span>
                  </div>
                </aside>
              </div>
            </div>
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
                        <span className="material-symbols-outlined" aria-hidden="true">skillet</span>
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
                        <span className="material-symbols-outlined" aria-hidden="true">point_of_sale</span>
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
                        <span className="material-symbols-outlined" aria-hidden="true">qr_code_2</span>
                      </span>
                      <h3>Cardápio QR Code na Mesa</h3>
                    </div>
                    <p>O cliente escaneia, escolhe e envia o pedido direto para a produção.</p>
                  </div>
                  <div className="lp-pp__mini-ui">
                    <div className="lp-pp__mini-row">
                      <span className="lp-pp__mini-label">Autoatendimento</span>
                      <span className="material-symbols-outlined lp-pp__pill--success" style={{ fontSize: 20 }} aria-hidden="true">smartphone</span>
                    </div>
                  </div>
                </article>

                <article className="lp-pp__feature-card lp-pp__feature-card-sm">
                  <div className="lp-pp__feature-card-top">
                    <div className="lp-pp__feature-icon-wrap">
                      <span className="lp-pp__feature-icon">
                        <span className="material-symbols-outlined" aria-hidden="true">receipt_long</span>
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
                        <span className="material-symbols-outlined" aria-hidden="true">payments</span>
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
                  <span className="material-symbols-outlined lp-pp__step-icon" aria-hidden="true">arrow_forward</span>
                </div>
                <h3>Pedido na mesa ou balcão</h3>
                <p>O garçom lança no PDV ou o cliente envia direto pelo Cardápio QR Code.</p>
              </div>
              <div className="lp-pp__step-card">
                <div className="lp-pp__step-card-top">
                  <span className="lp-pp__step-num">02</span>
                  <span className="material-symbols-outlined lp-pp__step-icon" aria-hidden="true">arrow_forward</span>
                </div>
                <h3>Produção instantânea no KDS</h3>
                <p>A cozinha acompanha o preparo por praça com cronômetro e alertas visuais.</p>
              </div>
              <div className="lp-pp__step-card">
                <div className="lp-pp__step-card-top">
                  <span className="lp-pp__step-num">03</span>
                  <span className="material-symbols-outlined lp-pp__step-icon" aria-hidden="true">check_circle</span>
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
      </main>

      {/* FOOTER */}
      <footer id="ecossistema" className="lp-pp__footer">
        <div className="lp-pp__container lp-pp__footer-inner">
          <p className="lp-pp__footer-copy">Passa Prato · Um produto Ponto Fixo</p>
          <div className="lp-pp__footer-links">
            <a href="#erp" className="lp-pp__footer-link">Ponto Fixo ERP</a>
            <a href="#visagix" className="lp-pp__footer-link">Visagix</a>
            <a href="#lgpd" className="lp-pp__footer-link lp-pp__footer-link--accent">Privacidade e LGPD</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
