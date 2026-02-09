'use client'

import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'
import Link from 'next/link'
import { api } from '@/lib/api'
import { formatDateBR } from '@/lib/utils'
import Menu from '@/components/Menu'

interface Transaction {
  id: string
  description: string
  amount: number
  type: string
  transaction_date: string
  category_name?: string
  category_color?: string
  credit_card_name?: string
  installments?: number
  current_installment?: number
  notes?: string
}

interface Invoice {
  id: string
  credit_card_id: string
  reference_month: number
  reference_year: number
  status: 'open' | 'closed' | 'paid'
  due_date: string
  total_amount: number | null
  paid_amount: number | null
  current_amount?: number
}

interface InstallmentInfo {
  parentId: string
  totalInstallments: number
  installments: Array<{
    id: string
    current_installment: number
    transaction_date: string
    amount: number
  }>
}

export default function InvoiceDetailPage() {
  const router = useRouter()
  const params = useParams()
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<any>(null)
  const [categories, setCategories] = useState<any[]>([])
  const [showEditModal, setShowEditModal] = useState(false)
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [showAdvanceModal, setShowAdvanceModal] = useState(false)
  const [advanceInfo, setAdvanceInfo] = useState<InstallmentInfo | null>(null)
  const [selectedInstallments, setSelectedInstallments] = useState<number[]>([])
  const [discountAmount, setDiscountAmount] = useState('')
  const [discountMode, setDiscountMode] = useState<'amount' | 'percentage'>('amount')
  const [formData, setFormData] = useState({
    description: '',
    amount: '',
    category_id: '',
    notes: ''
  })

  const invoiceId = params?.id as string

  useEffect(() => {
    const userData = localStorage.getItem('user')
    if (userData) {
      setUser(JSON.parse(userData))
    }

    const token = localStorage.getItem('token')
    if (!token) {
      router.push('/auth/login')
      return
    }

    if (invoiceId) {
      loadData()
    }
  }, [invoiceId])

  const loadData = async () => {
    try {
      const [invoiceData, transData, catData] = await Promise.all([
        api.getInvoice(invoiceId),
        api.getInvoiceTransactions(invoiceId),
        api.getCategories('expense')
      ])
      setInvoice(invoiceData)
      setTransactions(transData)
      setCategories(catData)
    } catch (error: any) {
      if (error.message?.includes('não autenticado')) {
        router.push('/auth/login')
      } else {
        console.error('Erro ao carregar dados:', error)
      }
    } finally {
      setLoading(false)
    }
  }

  const handleEdit = (t: Transaction) => {
    setEditingTransaction(t)
    let cleanDescription = t.description
      .replace(/\s*\(\d+x\)$/, '')
      .replace(/\s*\(\d+\/\d+\)$/, '')

    setFormData({
      description: cleanDescription,
      amount: t.amount.toString(),
      category_id: '',
      notes: t.notes || ''
    })
    setShowEditModal(true)
  }

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingTransaction) return

    try {
      await api.updateTransaction(editingTransaction.id, {
        description: formData.description,
        amount: parseFloat(formData.amount),
        category_id: formData.category_id || undefined,
        notes: formData.notes || undefined
      })
      setShowEditModal(false)
      setEditingTransaction(null)
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao atualizar transação')
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir esta transação? Se for parcelada, TODAS as parcelas serão excluídas.')) return

    try {
      await api.deleteTransaction(id)
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao excluir transação')
    }
  }

  const handleOpenAdvance = async (t: Transaction) => {
    try {
      const info = await api.getInstallments(t.id)
      setAdvanceInfo(info)

      // Selecionar automaticamente parcelas futuras
      const today = new Date()
      today.setHours(0, 0, 0, 0)

      const futureInstallments = info.installments
        .filter((i: any) => new Date(i.transaction_date) > today)
        .map((i: any) => i.current_installment)

      setSelectedInstallments([])
      setShowAdvanceModal(true)
    } catch (error: any) {
      alert(error.message || 'Erro ao carregar parcelas')
    }
  }

  const handleAdvanceConfirm = async () => {
    if (!advanceInfo || selectedInstallments.length === 0) {
      alert('Selecione pelo menos uma parcela')
      return
    }

    try {
      let discountValue: number | undefined = undefined
      if (discountAmount && parseFloat(discountAmount) > 0) {
        const baseAmount = advanceInfo.installments
          .filter(i => selectedInstallments.includes(i.current_installment))
          .reduce((sum, i) => sum + i.amount, 0)

        if (discountMode === 'percentage') {
          const percentage = parseFloat(discountAmount)
          discountValue = (baseAmount * percentage) / 100
        } else {
          discountValue = parseFloat(discountAmount)
        }
      }

      const result = await api.advanceInstallments(advanceInfo.parentId, selectedInstallments, discountValue)
      alert(result.message)
      setShowAdvanceModal(false)
      setAdvanceInfo(null)
      setSelectedInstallments([])
      setDiscountAmount('')
      setDiscountMode('amount')
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao adiantar parcelas')
    }
  }

  const handleRecalculate = async () => {
    if (!confirm('Tem certeza que deseja recalcular o total da fatura? Isso vai reabrir e fechar novamente para incluir todas as transações.')) {
      return
    }

    try {
      await api.recalculateInvoice(invoiceId)
      alert('Fatura recalculada com sucesso!')
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao recalcular fatura')
    }
  }

  const toggleInstallment = (num: number) => {
    setSelectedInstallments(prev =>
      prev.includes(num)
        ? prev.filter(n => n !== num)
        : [...prev, num].sort((a, b) => a - b)
    )
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value)
  }

  const formatMonth = (month: number, year: number) => {
    const monthNames = ['', 'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
    return `${monthNames[month]}/${year}`
  }

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'open': return 'Aberta'
      case 'closed': return 'Fechada'
      case 'paid': return 'Paga'
      default: return status
    }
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

  // Usar o valor que já vem da fatura (total_amount ou current_amount)
  // Se a fatura está fechada ou paga, usa total_amount. Se está aberta, usa current_amount calculado.
  const invoiceTotal = invoice?.status === 'closed' || invoice?.status === 'paid'
    ? (invoice?.total_amount || 0)
    : (invoice?.current_amount || invoice?.total_amount || 0)

  // Calcular totais das transações para exibição (apenas para referencia visual)
  const totalExpenses = transactions
    .filter(t => !t.type.includes('income'))
    .reduce((sum, t) => sum + t.amount, 0)

  const totalIncomes = transactions
    .filter(t => t.type.includes('income'))
    .reduce((sum, t) => sum + t.amount, 0)

  // Calcular valor restante a pagar (total - pagamentos)
  const remainingToPay = invoiceTotal - (invoice?.paid_amount || 0)

  return (
    <div className="min-h-screen bg-gray-50">
      <Menu userName={user?.name} />

      <main className="max-w-7xl mx-auto px-4 py-8">
        <div className="mb-6">
          <Link href="/cards" className="text-blue-600 hover:underline">
            &larr; Voltar aos Cartões
          </Link>
        </div>

        <div className="flex justify-between items-center mb-6">
          <div>
            <h1 className="text-3xl font-bold">
              Fatura {invoice && formatMonth(invoice.reference_month, invoice.reference_year)}
            </h1>
            {invoice && (
              <div className="flex items-center gap-3 mt-2">
                <span className={`px-3 py-1 rounded-full text-xs ${getStatusColor(invoice.status)}`}>
                  {getStatusLabel(invoice.status)}
                </span>
                <span className="text-sm text-gray-600">
                  Vence: {formatDateBR(invoice.due_date)}
                </span>
                {(invoice.status === 'closed' || invoice.status === 'paid') && (
                  <button
                    onClick={handleRecalculate}
                    className="px-3 py-1 bg-orange-600 text-white text-xs rounded hover:bg-orange-700"
                  >
                    🔄 Recalcular Total
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-2">Despesas</h3>
            <p className="text-2xl font-bold text-red-600">
              {formatCurrency(totalExpenses)}
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-2">Descontos</h3>
            <p className="text-2xl font-bold text-green-600">
              -{formatCurrency(totalIncomes)}
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-2">Total da Fatura</h3>
            <p className="text-2xl font-bold text-blue-600">
              {formatCurrency(invoiceTotal)}
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-2">Falta Pagar</h3>
            <p className="text-2xl font-bold text-orange-600">
              {formatCurrency(remainingToPay)}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              Pago: {formatCurrency(invoice?.paid_amount || 0)}
            </p>
          </div>
        </div>

        {/* Transactions List */}
        <div className="bg-white rounded-lg shadow-md">
          <div className="p-4 border-b">
            <h2 className="text-xl font-bold">Transações da Fatura</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Data</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Descrição</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Categoria</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Valor</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      {formatDateBR(t.transaction_date)}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      <div>
                        <p className="font-medium">{t.description}</p>
                        {t.installments && t.installments > 1 && (
                          <span className="text-xs text-gray-500">
                            ({t.current_installment}/{t.installments})
                          </span>
                        )}
                      </div>
                      {t.notes && (
                        <p className="text-xs text-gray-500 mt-1">{t.notes}</p>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      {t.category_name && (
                        <div className="flex items-center gap-2">
                          {t.category_color && (
                            <div
                              className="w-3 h-3 rounded-full"
                              style={{ backgroundColor: t.category_color }}
                            />
                          )}
                          <span>{t.category_name}</span>
                        </div>
                      )}
                    </td>
                    <td className={`px-6 py-4 text-sm text-right font-semibold ${
                      t.type.includes('income') ? 'text-green-600' : 'text-red-600'
                    }`}>
                      {t.type.includes('income') ? '+' : '-'}{formatCurrency(t.amount)}
                    </td>
                    <td className="px-6 py-4 text-sm text-right whitespace-nowrap">
                      {t.installments && t.installments > 1 && (
                        <button
                          onClick={() => handleOpenAdvance(t)}
                          className="text-purple-600 hover:underline mr-3"
                        >
                          Adiantar
                        </button>
                      )}
                      <button
                        onClick={() => handleEdit(t)}
                        className="text-blue-600 hover:underline mr-3"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => handleDelete(t.id)}
                        className="text-red-600 hover:underline"
                      >
                        Excluir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Edit Modal */}
        {showEditModal && editingTransaction && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
              <h3 className="text-xl font-bold mb-4">Editar Transação</h3>
              <form onSubmit={handleUpdate} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2">Descrição</label>
                  <input
                    type="text"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">Valor (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">Categoria</label>
                  <select
                    value={formData.category_id}
                    onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                  >
                    <option value="">Sem categoria</option>
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-2">Notas</label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    rows={2}
                  />
                </div>

                {editingTransaction.installments && editingTransaction.installments > 1 && (
                  <div className="bg-yellow-50 p-3 rounded-lg text-sm text-yellow-800">
                    Ao editar descrição ou categoria, todas as parcelas serão atualizadas automaticamente.
                  </div>
                )}

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEditModal(false)
                      setEditingTransaction(null)
                    }}
                    className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                  >
                    Atualizar
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal de Adiantamento */}
        {showAdvanceModal && advanceInfo && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4 max-h-[80vh] overflow-y-auto">
              <h3 className="text-xl font-bold mb-4">Adiantar Parcelas</h3>

              <p className="text-sm text-gray-600 mb-4">
                Selecione as parcelas que deseja adiantar:
              </p>

              <div className="space-y-2 mb-6">
                {advanceInfo.installments.map((inst) => {
                  const isPast = new Date(inst.transaction_date) <= new Date()
                  return (
                    <label
                      key={inst.current_installment}
                      className={`flex items-center gap-3 p-3 rounded border cursor-pointer ${
                        selectedInstallments.includes(inst.current_installment)
                          ? 'bg-purple-50 border-purple-300'
                          : isPast
                            ? 'bg-gray-50 border-gray-200'
                            : 'hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedInstallments.includes(inst.current_installment)}
                        onChange={() => toggleInstallment(inst.current_installment)}
                        className="w-4 h-4"
                      />
                      <div className="flex-1">
                        <span className="font-medium">
                          Parcela {inst.current_installment}/{advanceInfo.totalInstallments}
                        </span>
                        <span className="text-gray-500 ml-2">
                          R$ {inst.amount.toFixed(2)}
                        </span>
                      </div>
                      <span className={`text-xs ${isPast ? 'text-green-600' : 'text-gray-500'}`}>
                        {formatDateBR(inst.transaction_date)}
                        {isPast && ' (já venceu)'}
                      </span>
                    </label>
                  )
                })}
              </div>

              {selectedInstallments.length > 0 && (
                <div className="bg-purple-50 p-3 rounded mb-4">
                  <p className="text-sm font-medium text-purple-800">
                    Total a adiantar: R$ {(
                      advanceInfo.installments
                        .filter(i => selectedInstallments.includes(i.current_installment))
                        .reduce((sum, i) => sum + i.amount, 0)
                    ).toFixed(2)}
                  </p>
                  <p className="text-xs text-purple-600 mt-1">
                    {selectedInstallments.length} parcela(s) serão movidas para hoje
                  </p>
                </div>
              )}

              {/* Campos de desconto */}
              {selectedInstallments.length > 0 && (
                <div className="bg-green-50 p-3 rounded mb-4 border border-green-200">
                  <p className="text-sm font-medium text-green-800 mb-2">
                    💰 Desconto no Adiantamento
                  </p>
                  <div className="space-y-2">
                    <div>
                      <label className="block text-xs text-gray-600 mb-1">Tipo de desconto:</label>
                      <div className="flex gap-4">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="discountMode"
                            checked={discountMode === 'amount'}
                            onChange={() => setDiscountMode('amount')}
                            className="w-4 h-4"
                          />
                          <span className="text-sm">Valor (R$)</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="discountMode"
                            checked={discountMode === 'percentage'}
                            onChange={() => setDiscountMode('percentage')}
                            className="w-4 h-4"
                          />
                          <span className="text-sm">Percentual (%)</span>
                        </label>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-600 mb-1">
                        {discountMode === 'amount' ? 'Valor do desconto (R$)' : 'Percentual de desconto (%)'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={discountAmount}
                        onChange={(e) => setDiscountAmount(e.target.value)}
                        placeholder={discountMode === 'amount' ? '0,00' : '0,00'}
                        className="w-full px-3 py-2 border rounded-lg text-sm"
                      />
                    </div>
                    {discountAmount && parseFloat(discountAmount) > 0 && (
                      <div className="text-xs text-green-700">
                        {(() => {
                          const baseAmount = advanceInfo.installments
                            .filter(i => selectedInstallments.includes(i.current_installment))
                            .reduce((sum, i) => sum + i.amount, 0)
                          let discountValue = 0
                          if (discountMode === 'percentage') {
                            discountValue = (baseAmount * parseFloat(discountAmount)) / 100
                          } else {
                            discountValue = parseFloat(discountAmount)
                          }
                          const finalAmount = baseAmount - discountValue
                          return (
                            <div className="space-y-1">
                              <p>Base: R$ {baseAmount.toFixed(2)}</p>
                              <p>Desconto: <span className="font-semibold text-green-600">R$ {discountValue.toFixed(2)}</span></p>
                              <p>Final: <span className="font-semibold">R$ {finalAmount.toFixed(2)}</span></p>
                            </div>
                          )
                        })()}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setShowAdvanceModal(false)
                    setAdvanceInfo(null)
                    setSelectedInstallments([])
                    setDiscountAmount('')
                    setDiscountMode('amount')
                  }}
                  className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleAdvanceConfirm}
                  disabled={selectedInstallments.length === 0}
                  className="flex-1 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Adiantar
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
