'use client'

import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'
import Link from 'next/link'
import { api } from '@/lib/api'
import { formatDateBR } from '@/lib/utils'
import Menu from '@/components/Menu'

interface MonthTransaction {
  id: string
  description: string
  amount: number
  type: string
  transaction_date: string
  category_name?: string
  category_color?: string
  credit_card_name?: string
  bank_account_name?: string
  installments?: number
  current_installment?: number
  is_paid?: boolean
}

interface MonthInvoice {
  id: string
  cardName: string
  status: string
  dueDate: string
  total: number
  paid: number
  remaining: number
}

interface MonthSummary {
  expectedIncome: number
  receivedIncome: number
  totalInvoices: number
  totalPaidInvoices: number
  invoicesRemaining: number
  totalOtherExpenses: number
  accumulatedBalance: number
  currentMonthBalance: number
  byCategory: Array<{ name: string; amount: number; color: string | null }>
  byCard: Array<{ name: string; amount: number }>
}

export default function MonthViewPage() {
  const router = useRouter()
  const params = useParams()
  const [data, setData] = useState<{ transactions: MonthTransaction[]; invoices: MonthInvoice[]; summary: MonthSummary } | null>(null)
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<any>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [categories, setCategories] = useState<any[]>([])
  const [cards, setCards] = useState<any[]>([])
  const [showTransferModal, setShowTransferModal] = useState(false)
  const [showCreateBoxModal, setShowCreateBoxModal] = useState(false)
  const [transferData, setTransferData] = useState({ amount: '', description: '', target_box_id: '' })
  const [newBoxData, setNewBoxData] = useState({ name: '', type: 'goal' as 'available' | 'goal', target_amount: '' })
  const [formData, setFormData] = useState({
    description: '',
    amount: '',
    category_id: '',
    transaction_date: '',
    type: 'card_expense',
    credit_card_id: '',
    installments: '1'
  })

  const month = params?.month as string
  const year = params?.year as string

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

    if (month && year) {
      loadData()
    }
  }, [month, year])

  const loadData = async () => {
    try {
      const [monthData, catData, cardsData] = await Promise.all([
        api.getMonthTransactions(parseInt(month), parseInt(year)),
        api.getCategories('expense'),
        api.getCards()
      ])
      setData(monthData)
      setCategories(catData)
      setCards(cardsData)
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

  const handleEdit = (t: MonthTransaction) => {
    setEditingId(t.id)
    let cleanDescription = t.description
      .replace(/\s*\(\d+x\)$/, '')
      .replace(/\s*\(\d+\/\d+\)$/, '')

    setFormData({
      type: t.type,
      description: cleanDescription,
      amount: t.amount.toString(),
      category_id: '',
      credit_card_id: '',
      installments: '1',
      transaction_date: t.transaction_date.split('T')[0]
    })
    setShowForm(true)
  }

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingId) return

    try {
      await api.updateTransaction(editingId, {
        description: formData.description,
        amount: parseFloat(formData.amount),
        category_id: formData.category_id || undefined
      })
      setShowForm(false)
      setEditingId(null)
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao atualizar transação')
    }
  }

  const handleDelete = async (t: any) => {
    const isVirtual = t.id.startsWith('recurring-')
    const msg = isVirtual
      ? 'Tem certeza que deseja excluir esta despesa recorrente? Ela não vai mais aparecer nos meses futuros.'
      : 'Tem certeza que deseja excluir esta transação? Se for parcelada, TODAS as parcelas serão excluídas.'

    if (!confirm(msg)) return

    try {
      if (isVirtual && t.recurring_expense_id) {
        await api.deleteRecurringExpense(t.recurring_expense_id)
      } else {
        await api.deleteTransaction(t.id)
      }
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao excluir transação')
    }
  }

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api.transferToSavingsBox({
        savings_box_id: transferData.target_box_id,
        amount: parseFloat(transferData.amount),
        description: transferData.description || `Transferência - ${getMonthName(parseInt(month))} ${year}`,
        reference_month: parseInt(month),
        reference_year: parseInt(year),
      })
      setShowTransferModal(false)
      setTransferData({ amount: '', description: '', target_box_id: '' })
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao transferir')
    }
  }

  const handleCreateBox = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api.createSavingsBox({
        name: newBoxData.name,
        type: newBoxData.type,
        target_amount: newBoxData.target_amount ? parseFloat(newBoxData.target_amount) : undefined,
      })
      setShowCreateBoxModal(false)
      setNewBoxData({ name: '', type: 'available', target_amount: '' })
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao criar caixinha')
    }
  }

  const handleDeleteBox = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir esta caixinha?')) return
    try {
      await api.deleteSavingsBox(id)
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao excluir')
    }
  }

  const handleDeleteMovement = async (id: string) => {
    if (!confirm('Excluir este movimento?')) return
    try {
      await api.deleteSavingsMovement(id)
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao excluir movimento')
    }
  }

  const handleAddToBox = async (boxId: string) => {
    const valor = prompt('Valor a adicionar (use negativo pra retirar):')
    if (!valor) return
    const desc = prompt('Descrição:') || 'Ajuste manual'
    try {
      await api.addSavingsMovement({
        savings_box_id: boxId,
        amount: parseFloat(valor),
        description: desc,
        reference_month: parseInt(month),
        reference_year: parseInt(year),
      })
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro')
    }
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value)
  }

  const getMonthName = (monthNum: number) => {
    const names = ['', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
                   'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
    return names[monthNum] || ''
  }

  const CARD_COLORS = [
    '#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6',
    '#EC4899', '#06B6D4', '#F97316', '#6366F1', '#14B8A6'
  ]

  const renderPieChart = (slices: { name: string; amount: number; color: string }[], size = 180) => {
    const total = slices.reduce((s, d) => s + d.amount, 0)
    if (total === 0) return null

    const r = size / 2 - 10
    const cx = size / 2
    const cy = size / 2
    let currentAngle = -Math.PI / 2

    const paths = slices.map((slice, i) => {
      const sliceAngle = (slice.amount / total) * 2 * Math.PI
      const startAngle = currentAngle
      const endAngle = currentAngle + sliceAngle
      currentAngle = endAngle

      if (sliceAngle < 0.01) return null

      const x1 = cx + r * Math.cos(startAngle)
      const y1 = cy + r * Math.sin(startAngle)
      const x2 = cx + r * Math.cos(endAngle)
      const y2 = cy + r * Math.sin(endAngle)
      const largeArc = sliceAngle > Math.PI ? 1 : 0

      // Se for 100%, desenha um círculo completo
      if (slices.length === 1) {
        return (
          <circle key={i} cx={cx} cy={cy} r={r} fill={slice.color} />
        )
      }

      return (
        <path
          key={i}
          d={`M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`}
          fill={slice.color}
          stroke="white"
          strokeWidth="2"
        />
      )
    })

    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {paths}
      </svg>
    )
  }

  const getTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      'card_expense': 'Cartão',
      'recurring_bill': 'Recorrente',
      'recurring_bill_limited': 'Recorrente Limitada',
      'one_time_bill': 'Avulsa',
      'fixed_income': 'Renda Fixa',
      'variable_income': 'Renda Variável'
    }
    return labels[type] || type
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
          <Link href="/dashboard" className="text-blue-600 hover:underline">
            &larr; Voltar ao Dashboard
          </Link>
        </div>

        <div className="flex justify-between items-center mb-6">
          <h1 className="text-3xl font-bold">
            {getMonthName(parseInt(month))} {year}
          </h1>
          <div className="flex gap-2">
            <Link
              href={`/month/${parseInt(month) - 1 > 0 ? parseInt(month) - 1 : 12}/${parseInt(month) - 1 > 0 ? year : parseInt(year) - 1}`}
              className="px-4 py-2 border rounded-lg hover:bg-gray-50"
            >
              &larr; Mês Anterior
            </Link>
            <Link
              href={`/month/${parseInt(month) + 1 < 13 ? parseInt(month) + 1 : 1}/${parseInt(month) + 1 < 13 ? year : parseInt(year) + 1}`}
              className="px-4 py-2 border rounded-lg hover:bg-gray-50"
            >
              Próximo Mês &rarr;
            </Link>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-2">Renda do Mês</h3>
            <p className="text-2xl font-bold text-green-600">
              {formatCurrency(data?.summary.expectedIncome || 0)}
            </p>
          </div>

          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-sm text-gray-600 mb-2">Despesas do Mês</h3>
            <p className="text-2xl font-bold text-red-600">
              {formatCurrency((data?.summary.totalInvoices || 0) + (data?.summary.totalOtherExpenses || 0))}
            </p>
            <p className="text-sm text-gray-500 mt-1">
              Faturas: {formatCurrency(data?.summary.totalInvoices || 0)} (falta: {formatCurrency(data?.summary.invoicesRemaining || 0)})
            </p>
          </div>

          <div className={`bg-white p-6 rounded-lg shadow ${(data?.summary.currentMonthBalance || 0) >= 0 ? 'border-l-4 border-blue-500' : 'border-l-4 border-red-500'}`}>
            <h3 className="text-sm text-gray-600 mb-2">Sobra do Mês</h3>
            <p className={`text-3xl font-bold ${(data?.summary.currentMonthBalance || 0) >= 0 ? 'text-blue-600' : 'text-red-600'}`}>
              {formatCurrency(data?.summary.currentMonthBalance || 0)}
            </p>
            <p className="text-sm text-gray-500 mt-1">
              Renda - Despesas
            </p>
          </div>
        </div>

        {/* Sobras e Caixinhas */}
        {data && (
          <div className="bg-white p-6 rounded-lg shadow mb-8">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold">Sobras e Caixinhas</h2>
              <div className="flex gap-2">
                {(data as any).savings?.boxes?.filter((b: any) => !b.is_default).length > 0 && (
                  <button
                    onClick={() => setShowTransferModal(true)}
                    className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                  >
                    Transferir p/ Caixinha
                  </button>
                )}
                <button
                  onClick={() => setShowCreateBoxModal(true)}
                  className="px-3 py-1.5 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700"
                >
                  Nova Caixinha
                </button>
              </div>
            </div>

            {(() => {
              const savings = (data as any).savings
              const defaultBox = savings?.boxes?.find((b: any) => b.is_default)
              const otherBoxes = savings?.boxes?.filter((b: any) => !b.is_default) || []

              return (
                <>
                  {defaultBox && (
                    <div className="p-4 border-2 border-green-300 rounded-lg mb-3 bg-green-50">
                      <div className="flex justify-between items-center">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-lg">{defaultBox.name}</span>
                            <span className="text-xs px-2 py-0.5 rounded bg-green-200 text-green-800">Principal</span>
                          </div>
                          <span className="text-sm text-gray-600">Acumulado de todas as sobras até este mês</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className={`text-2xl font-bold ${defaultBox.balance >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                            {formatCurrency(defaultBox.balance)}
                          </span>
                          <button
                            onClick={() => handleAddToBox(defaultBox.id)}
                            className="text-sm px-2 py-1 bg-white border rounded hover:bg-gray-50"
                            title="Adicionar/Retirar"
                          >
                            +/-
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {otherBoxes.length > 0 && (
                    <div className="space-y-3 mb-3">
                      {otherBoxes.map((box: any) => (
                        <div key={box.id} className={`p-4 border rounded-lg ${box.type === 'goal' ? 'border-purple-200 bg-purple-50' : 'border-blue-200 bg-blue-50'}`}>
                          <div className="flex justify-between items-center">
                            <div className="flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold">{box.name}</span>
                                <span className={`text-xs px-2 py-0.5 rounded ${box.type === 'goal' ? 'bg-purple-200 text-purple-800' : 'bg-blue-200 text-blue-800'}`}>
                                  {box.type === 'goal' ? 'Objetivo' : 'Disponível'}
                                </span>
                              </div>
                              {box.type === 'goal' && box.target_amount && (
                                <div className="mt-2">
                                  <div className="flex justify-between text-xs text-gray-600 mb-1">
                                    <span>{formatCurrency(box.balance)}</span>
                                    <span>Meta: {formatCurrency(box.target_amount)}</span>
                                  </div>
                                  <div className="w-full bg-gray-200 rounded-full h-2">
                                    <div
                                      className="bg-purple-600 h-2 rounded-full transition-all"
                                      style={{ width: `${Math.min(100, (box.balance / box.target_amount) * 100)}%` }}
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-3 ml-4">
                              <span className={`text-xl font-bold ${box.balance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                {formatCurrency(box.balance)}
                              </span>
                              <button
                                onClick={() => handleAddToBox(box.id)}
                                className="text-sm px-2 py-1 bg-white border rounded hover:bg-gray-50"
                              >
                                +/-
                              </button>
                              <button
                                onClick={() => handleDeleteBox(box.id)}
                                className="text-red-500 hover:text-red-700 text-sm"
                              >
                                X
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )
            })()}

            {(data as any).savings?.movements && (data as any).savings.movements.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-gray-600 mb-2">Movimentos do mês</h3>
                <div className="space-y-1">
                  {(data as any).savings.movements.map((mov: any) => (
                    <div key={mov.id} className="flex items-center justify-between text-sm py-1.5 px-2 border-b">
                      <div className="flex-1">
                        <span>{mov.description}</span>
                        {mov.box_name && (
                          <span className="text-xs text-gray-500 ml-2">({mov.box_name})</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`font-medium ${mov.amount >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {mov.amount >= 0 ? '+' : ''}{formatCurrency(mov.amount)}
                        </span>
                        <button
                          onClick={() => handleDeleteMovement(mov.id)}
                          className="text-red-400 hover:text-red-600 text-xs"
                        >
                          x
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Invoices Section */}
        {data?.invoices && data.invoices.length > 0 && (
          <div className="bg-white p-6 rounded-lg shadow mb-8">
            <h2 className="text-xl font-bold mb-4">Faturas que Vencem em {getMonthName(parseInt(month))}</h2>
            <div className="space-y-3">
              {data.invoices.map((invoice) => (
                <div key={invoice.id} className="flex items-center justify-between p-4 border rounded-lg hover:bg-gray-50">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-semibold">{invoice.cardName}</span>
                      <span className={`text-xs px-2 py-1 rounded ${
                        invoice.status === 'open' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                      }`}>
                        {invoice.status === 'open' ? 'Aberta' : 'Fechada'}
                      </span>
                    </div>
                    <div className="text-sm text-gray-600">
                      Vence: {formatDateBR(invoice.dueDate)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold text-red-600">
                      {formatCurrency(invoice.total)}
                    </div>
                    {invoice.paid > 0 && (
                      <div className="text-sm text-gray-600">
                        Pago: {formatCurrency(invoice.paid)}
                      </div>
                    )}
                    {invoice.remaining > 0 && (
                      <div className="text-sm text-orange-600">
                        Falta: {formatCurrency(invoice.remaining)}
                      </div>
                    )}
                  </div>
                  <Link
                    href={`/invoices/${invoice.id}`}
                    className="ml-4 px-3 py-1 bg-blue-600 text-white text-sm rounded hover:bg-blue-700"
                  >
                    Ver Detalhes
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Rendas do Mês */}
        {(data as any)?.incomes && (data as any).incomes.length > 0 && (
          <div className="bg-white p-6 rounded-lg shadow mb-8">
            <h2 className="text-xl font-bold mb-4">Rendas do Mês</h2>
            <div className="space-y-3">
              {(data as any).incomes.map((income: any, idx: number) => (
                <div key={idx} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{income.description}</span>
                      {income.source === 'recurring' && (
                        <span className="text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-800">Recorrente</span>
                      )}
                      {income.source === 'pontual' && income.type === 'variable_income' && (
                        <span className="text-xs px-2 py-0.5 rounded bg-yellow-100 text-yellow-800">Pontual</span>
                      )}
                    </div>
                    <div className="text-sm text-gray-500">
                      {formatDateBR(income.date)}
                    </div>
                  </div>
                  <span className="font-bold text-green-600">
                    +{formatCurrency(income.amount)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between pt-3 border-t font-bold">
                <span>Total</span>
                <span className="text-green-600">
                  +{formatCurrency((data as any).incomes.reduce((sum: number, i: any) => sum + i.amount, 0))}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Outras Despesas (não-cartão) */}
        {data?.transactions && (() => {
          const otherExpenses = data.transactions.filter(
            (t: any) => ['one_time_bill', 'recurring_bill', 'recurring_bill_limited'].includes(t.type)
          )
          if (otherExpenses.length === 0) return null
          return (
            <div className="bg-white p-6 rounded-lg shadow mb-8">
              <h2 className="text-xl font-bold mb-4">Outras Despesas</h2>
              <div className="space-y-3">
                {otherExpenses.map((t: any) => (
                  <div key={t.id} className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{t.description}</span>
                        {t.type === 'recurring_bill' && (
                          <span className="text-xs px-2 py-0.5 rounded bg-purple-100 text-purple-800">Recorrente</span>
                        )}
                        {t.is_paid && (
                          <span className="text-xs px-2 py-0.5 rounded bg-green-100 text-green-800">Pago</span>
                        )}
                      </div>
                      <div className="text-sm text-gray-500">
                        {formatDateBR(t.transaction_date)}
                        {t.category_name && <span> - {t.category_name}</span>}
                        {t.bank_account_name && <span> - {t.bank_account_name}</span>}
                      </div>
                    </div>
                    <span className="font-bold text-red-600">
                      -{formatCurrency(t.amount)}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between pt-3 border-t font-bold">
                  <span>Total</span>
                  <span className="text-red-600">
                    -{formatCurrency(otherExpenses.reduce((sum: number, t: any) => sum + t.amount, 0))}
                  </span>
                </div>
              </div>
            </div>
          )
        })()}

        {/* By Category */}
        {data?.summary.byCategory && data.summary.byCategory.length > 0 && (
          <div className="bg-white p-6 rounded-lg shadow mb-8">
            <h2 className="text-xl font-bold mb-4">Por Categoria</h2>
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="flex-shrink-0">
                {renderPieChart(
                  data.summary.byCategory.map(cat => ({
                    name: cat.name,
                    amount: cat.amount,
                    color: cat.color || '#9CA3AF'
                  }))
                )}
              </div>
              <div className="flex-1 space-y-2 w-full">
                {data.summary.byCategory.map((cat, idx) => {
                  const total = data.summary.byCategory.reduce((s, c) => s + c.amount, 0)
                  const pct = total > 0 ? ((cat.amount / total) * 100).toFixed(1) : '0'
                  return (
                    <div key={idx} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div
                          className="w-4 h-4 rounded"
                          style={{ backgroundColor: cat.color || '#9CA3AF' }}
                        />
                        <span className="font-medium">{cat.name}</span>
                        <span className="text-xs text-gray-400">{pct}%</span>
                      </div>
                      <span className="font-semibold text-red-600">
                        -{formatCurrency(cat.amount)}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* By Card */}
        {data?.summary.byCard && data.summary.byCard.length > 0 && (
          <div className="bg-white p-6 rounded-lg shadow mb-8">
            <h2 className="text-xl font-bold mb-4">Por Cartão</h2>
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="flex-shrink-0">
                {renderPieChart(
                  data.summary.byCard.map((card, idx) => ({
                    name: card.name,
                    amount: card.amount,
                    color: CARD_COLORS[idx % CARD_COLORS.length]
                  }))
                )}
              </div>
              <div className="flex-1 space-y-2 w-full">
                {data.summary.byCard.map((card, idx) => {
                  const total = data.summary.byCard.reduce((s, c) => s + c.amount, 0)
                  const pct = total > 0 ? ((card.amount / total) * 100).toFixed(1) : '0'
                  return (
                    <div key={idx} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div
                          className="w-4 h-4 rounded"
                          style={{ backgroundColor: CARD_COLORS[idx % CARD_COLORS.length] }}
                        />
                        <span className="font-medium">{card.name}</span>
                        <span className="text-xs text-gray-400">{pct}%</span>
                      </div>
                      <span className="font-semibold text-red-600">
                        -{formatCurrency(card.amount)}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* Transactions List */}
        <div className="bg-white rounded-lg shadow-md">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Data</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Descrição</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Tipo</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Categoria</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Cartão/Conta</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Valor</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {data?.transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      {formatDateBR(t.transaction_date)}
                    </td>
                    <td className="px-6 py-4 text-sm font-medium">
                      {t.description}
                      {t.installments && t.installments > 1 && (
                        <span className="text-xs text-gray-500 ml-2">
                          ({t.current_installment}/{t.installments})
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {getTypeLabel(t.type)}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {t.category_name || '-'}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {t.credit_card_name || t.bank_account_name || '-'}
                    </td>
                    <td className={`px-6 py-4 text-sm text-right font-semibold ${
                      t.type?.includes('income') ? 'text-green-600' : 'text-red-600'
                    }`}>
                      {t.type?.includes('income') ? '+' : '-'}{formatCurrency(t.amount)}
                    </td>
                    <td className="px-6 py-4 text-sm text-right whitespace-nowrap">
                      {!t.id.startsWith('recurring-') && (
                        <button
                          onClick={() => handleEdit(t)}
                          className="text-blue-600 hover:underline mr-3"
                        >
                          Editar
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(t)}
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

        {/* Edit Form Modal */}
        {showForm && (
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
                    <option value="">Selecione...</option>
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2 bg-yellow-50 p-3 rounded-lg text-sm text-yellow-800">
                  Ao editar descrição ou categoria em transações parceladas, todas as parcelas serão atualizadas automaticamente.
                </div>

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false)
                      setEditingId(null)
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
        {/* Modal Transferir da Sobra Mensal Total para Caixinha */}
        {showTransferModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
              <h3 className="text-xl font-bold mb-4">Transferir da Sobra Mensal Total</h3>
              <p className="text-sm text-gray-600 mb-4">Retira da Sobra Mensal Total e deposita na caixinha escolhida</p>
              <form onSubmit={handleTransfer} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2">Caixinha destino</label>
                  <select
                    value={transferData.target_box_id}
                    onChange={(e) => setTransferData({ ...transferData, target_box_id: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    required
                  >
                    <option value="">Selecione...</option>
                    {(data as any)?.savings?.boxes?.filter((b: any) => !b.is_default).map((box: any) => (
                      <option key={box.id} value={box.id}>{box.name} ({box.type === 'goal' ? 'Objetivo' : 'Disponível'})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Valor (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={transferData.amount}
                    onChange={(e) => setTransferData({ ...transferData, amount: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Descrição (opcional)</label>
                  <input
                    type="text"
                    value={transferData.description}
                    onChange={(e) => setTransferData({ ...transferData, description: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    placeholder="Transferência para caixinha"
                  />
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setShowTransferModal(false)} className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50">Cancelar</button>
                  <button type="submit" className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">Transferir</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Criar Caixinha */}
        {showCreateBoxModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
              <h3 className="text-xl font-bold mb-4">Nova Caixinha</h3>
              <form onSubmit={handleCreateBox} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2">Nome</label>
                  <input
                    type="text"
                    value={newBoxData.name}
                    onChange={(e) => setNewBoxData({ ...newBoxData, name: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    placeholder="Impressora 3D, Reserva..."
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Tipo</label>
                  <select
                    value={newBoxData.type}
                    onChange={(e) => setNewBoxData({ ...newBoxData, type: e.target.value as 'available' | 'goal' })}
                    className="w-full px-4 py-2 border rounded-lg"
                  >
                    <option value="available">Disponível (conta no saldo)</option>
                    <option value="goal">Objetivo (não conta no saldo)</option>
                  </select>
                </div>
                {newBoxData.type === 'goal' && (
                  <div>
                    <label className="block text-sm font-medium mb-2">Meta (R$) - opcional</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newBoxData.target_amount}
                      onChange={(e) => setNewBoxData({ ...newBoxData, target_amount: e.target.value })}
                      className="w-full px-4 py-2 border rounded-lg"
                      placeholder="1500.00"
                    />
                  </div>
                )}
                <div className="flex gap-3">
                  <button type="button" onClick={() => setShowCreateBoxModal(false)} className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50">Cancelar</button>
                  <button type="submit" className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700">Criar</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
