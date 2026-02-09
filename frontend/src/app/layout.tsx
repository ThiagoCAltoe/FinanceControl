import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'FinControl - Controle Financeiro Pessoal',
  description: 'Sistema de controle financeiro pessoal com gestão de cartões e projeções',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  )
}
