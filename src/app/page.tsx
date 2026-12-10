import type { Metadata } from 'next'
import LandingPP from './LandingPP'

export const metadata: Metadata = {
  title: 'Passa Prato — PDV, Cardápio QR Code e KDS para Restaurantes',
  description: 'Do pedido na mesa ao fechamento do caixa: PDV ágil, cardápio QR Code e monitor de cozinha (KDS) sincronizados em tempo real.',
}

export default function Home() {
  return <LandingPP />
}
