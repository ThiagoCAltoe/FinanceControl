'use client'

import { useState, useEffect } from 'react'
import { api } from '@/lib/api'
import { formatDateBR } from '@/lib/utils'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Menu from '@/components/Menu'

interface Invoice {
  id: string
  credit_card_id: string
  reference_month: number
  reference_year: number
  status: 'open' | 'closed' | 'paid'
  due_date: string
  total_amount: number | null
  paid_amount: number | null
  transactions_count: number
  current_amount?: number  // Para faturas abertas, valor atual das transações
}

interface Card {
  id: string
  name: string
}

export default function CardInvoicesPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter()
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [card, setCard] = useState<Card | null>(null)
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<any>(null)
  const [cardId, setCardId] = useState<string | null>(null)
  const [showPaymentsModal, setShowPaymentsModal] = useState(false)
  const [selectedInvoicePayments, setSelectedInvoicePayments] = useState<any>(null)

  useEffect(() => {
    params.then(p => setCardId(p.id))
  }, [params])

  useEffect(() => {
    if (!cardId) return

    const token = localStorage.getItem('token')
    const userData = localStorage.getItem('user')

    if (!token) {
      router.push('/auth/login')
      return
    }

    if (userData) {
      setUser(JSON.parse(userData))
    }

    loadInvoices()
  }, [cardId])

  const loadInvoices = async () => {
    if (!cardId) return

    try {
      const [invoicesData] = await Promise.all([
        api.getInvoices(cardId)
      ])
      setInvoices(invoicesData)
    } catch (error: any) {
      if (error.message.includes('não autenticado')) {
        router.push('/auth/login')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleViewPayments = async (invoiceId: string, invoiceMonth: number, invoiceYear: number) => {
    try {
      const payments = await api.getInvoicePayments(invoiceId)
      setSelectedInvoicePayments({
        invoiceId,
        month: invoiceMonth,
        year: invoiceYear,
        payments
      })
      setShowPaymentsModal(true)
    } catch (error: any) {
      alert(error.message || 'Erro ao carregar pagamentos')
    }
  }

  const handleDeletePayment = async (paymentId: string) => {
    if (!confirm('Tem certeza que deseja deletar este pagamento?')) return

    try {
      await api.deleteInvoicePayment(paymentId)
      // Recarregar pagamentos se o modal estiver aberto
      if (selectedInvoicePayments) {
        const payments = await api.getInvoicePayments(selectedInvoicePayments.invoiceId)
        setSelectedInvoicePayments({
          ...selectedInvoicePayments,
          payments
        })
      }
      loadInvoices()
    } catch (error: any) {
      alert(error.message || 'Erro ao deletar pagamento')
    }
  }

  const handleCloseInvoice = async (invoiceId: string) => {
    try {
      await api.closeInvoice(invoiceId)
      loadInvoices()
    } catch (error: any) {
      alert(error.message || 'Erro ao fechar fatura')
    }
  }

  const handlePayInvoice = async (invoiceId: string, totalAmount: number | null, paidAmount: number | null) => {
    const remaining = totalAmount && paidAmount ? totalAmount - paidAmount : totalAmount

    const message = remaining
      ? `Quanto quer pagar?\n(Deixe vazio para pagar R$ ${formatCurrency(remaining)} que falta)\n\nJá pago: ${paidAmount ? formatCurrency(paidAmount) : 'R$ 0,00'}`
      : 'Quanto quer pagar? (deixe vazio para pagar tudo)'

    const amountInput = prompt(message)
    if (amountInput === null) return

    const amount = amountInput.trim() === '' ? undefined : parseFloat(amountInput)

    try {
      await api.payInvoice(invoiceId, {
        amount,
        payment_method: 'Dinheiro'
      })
      loadInvoices()
      alert('Pagamento registrado!')
    } catch (error: any) {
      alert(error.message || 'Erro ao pagar fatura')
    }
  }

  // Verifica se a fatura tem crédito disponível (pagou MAIS do que o total)
  const hasCredit = (invoice: Invoice) => {
    if (!invoice.paid_amount) return false

    // Para faturas abertas, usa current_amount
    const total = invoice.status === 'open' && invoice.current_amount !== undefined
      ? invoice.current_amount
      : invoice.total_amount

    if (!total) return false
    // Só tem crédito se pagou mais do que o total
    return invoice.paid_amount > total
  }

  // Calcula o crédito disponível (só se pagou MAIS do que o total)
  const getCreditAmount = (invoice: Invoice) => {
    if (!invoice.paid_amount) return 0

    // Para faturas abertas, usa current_amount
    const total = invoice.status === 'open' && invoice.current_amount !== undefined
      ? invoice.current_amount
      : invoice.total_amount

    if (!total) return 0
    // Crédito é o que pagou a mais do total
    return Math.max(0, invoice.paid_amount - total)
  }

  // Calcula quanto falta pagar
  const getRemainingAmount = (invoice: Invoice) => {
    // Para faturas abertas, usa current_amount
    const total = invoice.status === 'open' && invoice.current_amount !== undefined
      ? invoice.current_amount
      : invoice.total_amount

    if (!total) return null
    const paid = invoice.paid_amount || 0
    const remaining = total - paid
    return remaining > 0 ? remaining : 0
  }

  const handleTransferCredit = async (fromInvoiceId: string, fromInvoiceTotal: number | null, fromInvoicePaid: number | null) => {
    // Mostrar faturas disponíveis para transferir
    const availableInvoices = invoices.filter(inv =>
      inv.id !== fromInvoiceId &&
      inv.status !== 'paid' &&
      (inv.total_amount !== null || inv.transactions_count > 0)
    )

    if (availableInvoices.length === 0) {
      alert('Nenhuma fatura disponível para receber crédito.')
      return
    }

    // Criar lista de opções
    const options = availableInvoices.map((inv, idx) =>
      `${idx + 1}. ${formatMonth(inv.reference_month, inv.reference_year)} - ${inv.total_amount ? formatCurrency(inv.total_amount) : 'R$ 0,00'}`
    ).join('\n')

    const creditAmount = fromInvoiceTotal && fromInvoicePaid ? fromInvoicePaid - fromInvoiceTotal : 0

    const selection = prompt(
      `Transferir ${formatCurrency(creditAmount)} de crédito\n\nPara qual fatura?\n\n${options}\n\nDigite o número:`
    )

    if (selection === null) return

    const selectedIndex = parseInt(selection) - 1
    if (isNaN(selectedIndex) || selectedIndex < 0 || selectedIndex >= availableInvoices.length) {
      alert('Opção inválida')
      return
    }

    const toInvoice = availableInvoices[selectedIndex]

    try {
      await api.transferCredit(fromInvoiceId, toInvoice.id)
      alert(`Crédito transferido com sucesso!`)
      loadInvoices()
    } catch (error: any) {
      alert(error.message || 'Erro ao transferir crédito')
    }
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value)
  }

  const formatMonth = (month: number, year: number) => {
    const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
    return `${monthNames[month - 1]}/${year}`
  }

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'open': return 'Aberta'
      case 'closed': return 'Fechada'
      case 'paid': return 'Paga'
      default: return status
    }
  }

  // Verifica se a fatura pode ser fechada (mês atual ou anterior)
  const canCloseInvoice = (invoice: Invoice) => {
    const now = new Date()
    const invoiceDate = new Date(invoice.reference_year, invoice.reference_month - 1, 1)
    return invoiceDate <= new Date(now.getFullYear(), now.getMonth(), 1)
  }

  // Verifica se deve mostrar a fatura (tem valor ou é do mês atual/últimos meses)
  const shouldShowInvoice = (invoice: Invoice) => {
    const now = new Date()
    const invoiceDate = new Date(invoice.reference_year, invoice.reference_month - 1, 1)
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)

    // Calcular o valor da fatura
    const total = invoice.status === 'open' && invoice.current_amount !== undefined
      ? invoice.current_amount
      : invoice.total_amount

    // Se tem valor positivo, mostra
    if (total && total > 0) return true

    // Se tem pagamentos, mostra
    if (invoice.paid_amount && invoice.paid_amount > 0) return true

    // Se é do mês atual ou anterior e tem transações, mostra
    if (invoiceDate <= currentMonthStart && invoice.transactions_count > 0) return true

    // Esconder faturas futuras sem valor e sem transações
    return false
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'open': return 'bg-yellow-100 text-yellow-800'
      case 'closed': return 'bg-blue-100 text-blue-800'
      case 'paid': return 'bg-green-100 text-green-800'
      default: return 'bg-gray-100 text-gray-800'
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl">Carregando...</div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Menu userName={user?.name} />

      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="mb-6">
          <a href="/cards" className="text-blue-600 hover:underline">
            &larr; Voltar aos Cartões
          </a>
        </div>

        <h1 className="text-3xl font-bold mb-6">Faturas do Cartão</h1>

        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
          <p className="text-sm text-blue-800">
            💡 <strong>Dica:</strong> Clique no botão "Ver Detalhes" de cada fatura para ver e editar todas as transações daquele mês.
          </p>
        </div>

        {invoices.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-500">Nenhuma fatura encontrada</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {invoices.filter(shouldShowInvoice).map((invoice) => (
              <div key={invoice.id} className="bg-white rounded-lg shadow-md p-6">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-xl font-bold">
                      {formatMonth(invoice.reference_month, invoice.reference_year)}
                    </h3>
                    <p className="text-sm text-gray-500">
                      {invoice.transactions_count} {invoice.transactions_count === 1 ? 'transação' : 'transações'}
                    </p>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-xs ${getStatusColor(invoice.status)}`}>
                    {getStatusLabel(invoice.status)}
                  </span>
                </div>

                <div className="space-y-2 mb-4">
                  {(() => {
                    // Para faturas abertas, usa current_amount; para fechadas, usa total_amount
                    const total = invoice.status === 'open' && invoice.current_amount !== undefined
                      ? invoice.current_amount
                      : invoice.total_amount

                    return (
                      <>
                        <div className="flex justify-between">
                          <span className="text-gray-500">Total:</span>
                          <span className="font-bold text-lg">
                            {total !== null && total !== undefined ? formatCurrency(total) : '-'}
                          </span>
                        </div>
                        {invoice.paid_amount !== null && invoice.paid_amount > 0 && (
                          <div className="flex justify-between">
                            <span className="text-gray-500">Pago:</span>
                            <span className="font-semibold text-green-600">
                              {formatCurrency(invoice.paid_amount)}
                            </span>
                          </div>
                        )}
                        {total && invoice.paid_amount !== null && total > invoice.paid_amount && (
                          <div className="flex justify-between">
                            <span className="text-gray-500">Falta pagar:</span>
                            <span className="font-semibold text-orange-600">
                              {formatCurrency(total - invoice.paid_amount)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span className="text-gray-500">Vencimento:</span>
                          <span className="font-semibold">
                            {formatDateBR(invoice.due_date)}
                          </span>
                        </div>
                      </>
                    )
                  })()}
                </div>

                <div className="flex gap-2 flex-wrap">
                  {invoice.status === 'open' && canCloseInvoice(invoice) && (
                    <button
                      onClick={() => handleCloseInvoice(invoice.id)}
                      className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
                    >
                      Fechar Fatura
                    </button>
                  )}
                  {(invoice.status === 'closed' || (invoice.status !== 'paid' && invoice.paid_amount !== null && invoice.total_amount && invoice.total_amount > invoice.paid_amount)) && (
                    <button
                      onClick={() => handlePayInvoice(invoice.id, invoice.total_amount, invoice.paid_amount)}
                      className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm"
                    >
                      {invoice.paid_amount !== null && invoice.paid_amount > 0 ? 'Adicionar Pagamento' : 'Pagar Fatura'}
                    </button>
                  )}
                  {hasCredit(invoice) && (
                    <button
                      onClick={() => handleTransferCredit(invoice.id, invoice.total_amount, invoice.paid_amount)}
                      className="flex-1 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 text-sm"
                      title={`Transferir ${formatCurrency(getCreditAmount(invoice))} de crédito`}
                    >
                      Transferir Crédito ({formatCurrency(getCreditAmount(invoice))})
                    </button>
                  )}
                  {invoice.paid_amount !== null && invoice.paid_amount > 0 && (
                    <button
                      onClick={() => handleViewPayments(invoice.id, invoice.reference_month, invoice.reference_year)}
                      className="flex-1 px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 text-sm"
                    >
                      Ver Pagamentos
                    </button>
                  )}
                  <Link
                    href={`/invoices/${invoice.id}`}
                    className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 text-sm text-center"
                  >
                    Ver Detalhes
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Modal de Pagamentos */}
      {showPaymentsModal && selectedInvoicePayments && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4 max-h-[80vh] overflow-y-auto">
            <h3 className="text-xl font-bold mb-4">
              Pagamentos - {formatMonth(selectedInvoicePayments.month, selectedInvoicePayments.year)}
            </h3>

            {selectedInvoicePayments.payments.length === 0 ? (
              <p className="text-gray-500 text-center py-4">Nenhum pagamento encontrado</p>
            ) : (
              <div className="space-y-3">
                {selectedInvoicePayments.payments.map((payment: any) => (
                  <div key={payment.id} className="border rounded-lg p-3 flex justify-between items-center">
                    <div>
                      <p className="font-semibold text-green-600">
                        {formatCurrency(payment.amount)}
                      </p>
                      <p className="text-sm text-gray-500">
                        {formatDateBR(payment.payment_date)}
                      </p>
                      {payment.payment_method && (
                        <p className="text-xs text-gray-400">{payment.payment_method}</p>
                      )}
                    </div>
                    <button
                      onClick={() => handleDeletePayment(payment.id)}
                      className="text-red-600 hover:text-red-800 text-sm"
                    >
                      Deletar
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4">
              <button
                onClick={() => {
                  setShowPaymentsModal(false)
                  setSelectedInvoicePayments(null)
                }}
                className="w-full px-4 py-2 border rounded-lg hover:bg-gray-50"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
