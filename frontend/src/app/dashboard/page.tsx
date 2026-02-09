'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { formatDateBR } from '@/lib/utils'
import { useRouter } from 'next/navigation'
import Menu from '@/components/Menu'

export default function DashboardPage() {
  const router = useRouter()
  const [dashboard, setDashboard] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<any>(null)

  useEffect(() => {
    const token = localStorage.getItem('token')
    const userData = localStorage.getItem('user')

    if (!token) {
      router.push('/auth/login')
      return
    }

    if (userData) {
      setUser(JSON.parse(userData))
    }

    loadDashboard()
  }, [])

  const loadDashboard = async () => {
    try {
      const data = await api.getDashboard()
      setDashboard(data)
    } catch (error) {
      console.error('Erro ao carregar dashboard:', error)
    } finally {
      setLoading(false)
    }
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value)
  }

  const handleQuickPayInvoice = async (cardId: string, invoice: any) => {
    if (!confirm(`Pagar fatura de ${invoice.monthName} ${invoice.year}? Valor: ${formatCurrency(invoice.remaining || invoice.amount)}`)) {
      return
    }

    try {
      // Buscar o ID da fatura real no banco
      const invoices = await api.getInvoices(cardId)
      const realInvoice = invoices.find((inv: any) => inv.reference_month === invoice.month && inv.reference_year === invoice.year)

      if (!realInvoice?.id) {
        alert('Erro: fatura não encontrada')
        return
      }

      // Pagar o valor total da fatura
      const amountToPay = invoice.remaining || invoice.amount
      await api.payInvoice(realInvoice.id, {
        amount: amountToPay,
        payment_date: new Date().toISOString().split('T')[0]
      })

      // Recarregar dashboard
      loadDashboard()
    } catch (error: any) {
      alert('Erro ao pagar fatura: ' + (error.message || 'Erro desconhecido'))
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-xl">Carregando...</div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Menu userName={user?.name} />

      <main className="max-w-7xl mx-auto px-4 py-8">

        {/* Month Navigation */}
        <div className="mb-6">
          <Link
            href={`/month/${dashboard?.currentMonth?.month || new Date().getMonth() + 1}/${dashboard?.currentMonth?.year || new Date().getFullYear()}`}
            className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium"
          >
            📅 Ver Mês Completo &rarr;
          </Link>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-2">Renda Esperada</h3>
            <p className="text-2xl font-bold text-green-600">
              {formatCurrency(dashboard?.currentMonth?.expectedIncome || 0)}
            </p>
            <p className="text-sm text-gray-500 mt-1">
              Recebido: {formatCurrency(dashboard?.currentMonth?.receivedIncome || 0)}
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-2">Despesas do Mês</h3>
            <p className="text-2xl font-bold text-red-600">
              {formatCurrency(dashboard?.currentMonth?.totalExpenses || 0)}
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-2">Saldo do Mês</h3>
            <p className={`text-2xl font-bold ${dashboard?.currentMonth?.balance >= 0 ? 'text-blue-600' : 'text-red-600'}`}>
              {formatCurrency(dashboard?.currentMonth?.balance || 0)}
            </p>
          </div>
        </div>

        {/* Recent Transactions */}
        <div className="bg-white p-6 rounded-lg shadow mb-8">
          <h2 className="text-xl font-bold mb-4">Transações Recentes</h2>
          {dashboard?.recentTransactions?.length > 0 ? (
            <div className="space-y-3">
              {dashboard.recentTransactions.slice(0, 5).map((t: any) => (
                <div key={t.id} className="flex justify-between items-center border-b pb-3">
                  <div>
                    <p className="font-medium">{t.description}</p>
                    <p className="text-sm text-gray-600">{formatDateBR(t.transaction_date)}</p>
                  </div>
                  <p className={`font-bold ${t.type.includes('income') ? 'text-green-600' : 'text-red-600'}`}>
                    {t.type.includes('income') ? '+' : '-'} {formatCurrency(t.amount)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-gray-500">Nenhuma transação encontrada</p>
          )}
        </div>

        {/* Credit Cards */}
        {dashboard?.creditCards?.length > 0 && (
          <div className="bg-white p-6 rounded-lg shadow">
            <h2 className="text-xl font-bold mb-4">Cartões de Crédito</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {dashboard.creditCards.map((card: any) => (
                <Link key={card.id} href={`/cards/${card.id}/invoices`} className="block">
                  <div className="border rounded-lg p-4 hover:shadow-md transition-shadow">
                    <div className="flex justify-between items-start mb-3">
                      <h3 className="font-bold">{card.name}</h3>
                      <span className="text-xs text-blue-600">Ver faturas →</span>
                    </div>

                    {/* Invoices */}
                    {card.invoices?.map((invoice: any) => (
                      <div key={`${invoice.month}-${invoice.year}`} className="mb-3 pb-3 border-b last:border-0 last:mb-0 last:pb-0">
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-sm font-medium">
                            {invoice.monthName} {invoice.year}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className={`text-xs px-2 py-1 rounded font-medium ${
                              invoice.status === 'paid' ? 'bg-green-100 text-green-700' :
                              invoice.status === 'closed' ? 'bg-yellow-100 text-yellow-700' :
                              'bg-blue-100 text-blue-700'
                            }`}>
                              {invoice.status === 'paid' ? 'PAGO' :
                               invoice.status === 'closed' ? 'FECHADA' :
                               'ABERTA'}
                            </span>
                            {invoice.status === 'closed' && (
                              <button
                                onClick={(e) => {
                                  e.preventDefault()
                                  handleQuickPayInvoice(card.id, invoice)
                                }}
                                className="text-xs px-2 py-1 bg-green-600 text-white rounded hover:bg-green-700"
                                title="Marcar como paga"
                              >
                                💰 Pagar
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-lg font-semibold">
                          {formatCurrency(invoice.remaining || invoice.amount)}
                        </p>
                        {invoice.paid > 0 && (
                          <p className="text-xs text-green-600">
                            Pago: {formatCurrency(invoice.paid)}
                          </p>
                        )}
                        <p className="text-xs text-gray-500">
                          Vence: {formatDateBR(invoice.dueDate)}
                        </p>
                    </div>
                    ))}

                    {card.creditLimit && (
                      <div className="mt-3 pt-3 border-t">
                        <p className="text-sm text-gray-600">
                          Limite: {formatCurrency(card.creditLimit)} ({card.usagePercentage.toFixed(1)}% usado)
                        </p>
                      </div>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
