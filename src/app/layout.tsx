import type { Metadata } from "next";
import "./globals.css";
export const metadata:Metadata={title:{default:"Nome restaurante · Restaurante turco",template:"%s · Nome restaurante"},description:"Estoque, compras, fornecedores e finanças do seu restaurante."};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content="#0B3324" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block" rel="stylesheet" />
      </head>
      <body><a className="skip-link" href="#main-content">Pular para o conteúdo</a>{children}</body>
    </html>
  )
}
