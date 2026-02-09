'use client'

import { useState, useEffect } from 'react'
import { api } from '@/lib/api'
import { formatDateBR } from '@/lib/utils'
import { useRouter } from 'next/navigation'
import Menu from '@/components/Menu'

interface Transaction {
  id: string
  description: string
  amount: number
  type: string
  transaction_date: string
  category_id?: string
  category_name?: string
  credit_card_id?: string
  credit_card_name?: string
  installments?: number
  current_installment?: number
  notes?: string
}

interface Category {
  id: string
  name: string
  type: string
}

interface Card {
  id: string
  name: string
}

interface InvoicePayment {
  id: string
  invoice_id: string
  amount: number
  payment_date: string
  payment_method?: string
  reference_month: number
  reference_year: number
  credit_card_name?: string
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
  currentInvoice?: {
    status: string
    closingDate: string
    dueDate: string
  }
}

export default function TransactionsPage() {
  const router = useRouter()
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [user, setUser] = useState<any>(null)
  const [cardInvoices, setCardInvoices] = useState<any[]>([])
  const [invoicePayments, setInvoicePayments] = useState<InvoicePayment[]>([])

  const [formData, setFormData] = useState({
    type: 'card_expense',
    description: '',
    amount: '',
    category_id: '',
    credit_card_id: '',
    invoice_id: '',
    installments: '1',
    day_of_month: '1',
    transaction_date: new Date().toISOString().split('T')[0]
  })

  const [previewInstallment, setPreviewInstallment] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [amountMode, setAmountMode] = useState<'total' | 'installment'>('total')

  // Estados para modal de adiantamento
  const [showAdvanceModal, setShowAdvanceModal] = useState(false)
  const [advanceInfo, setAdvanceInfo] = useState<InstallmentInfo | null>(null)
  const [selectedInstallments, setSelectedInstallments] = useState<number[]>([])
  const [discountAmount, setDiscountAmount] = useState('')
  const [discountMode, setDiscountMode] = useState<'amount' | 'percentage'>('amount')

  useEffect(() => {
    const userData = localStorage.getItem('user')
    if (userData) {
      setUser(JSON.parse(userData))
    }
    loadData()
  }, [])

  // Calcular preview da parcela ou total
  useEffect(() => {
    if ((formData.type === 'card_expense' || formData.type === 'recurring_bill_limited') && formData.amount && formData.installments) {
      const valor = parseFloat(formData.amount)
      const parcelas = parseInt(formData.installments)
      if (valor > 0 && parcelas > 0) {
        if (amountMode === 'total') {
          // Usuário digitou o total, mostrar valor da parcela
          setPreviewInstallment(valor / parcelas)
        } else {
          // Usuário digitou valor da parcela, mostrar total
          setPreviewInstallment(valor * parcelas)
        }
      } else {
        setPreviewInstallment(null)
      }
    } else {
      setPreviewInstallment(null)
    }
  }, [formData.amount, formData.installments, formData.type, amountMode])

  const loadData = async () => {
    try {
      const [transData, catData, cardsData, paymentsData] = await Promise.all([
        api.getTransactions(),
        api.getCategories('expense'),
        api.getCards(),
        api.getAllInvoicePayments()
      ])
      setTransactions(transData)
      setCategories(catData)
      setCards(cardsData)
      setInvoicePayments(paymentsData)
    } catch (error: any) {
      if (error.message.includes('não autenticado')) {
        router.push('/auth/login')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Se for pagamento de cartão, trata diferente
    if (formData.type === 'card_payment') {
      try {
        if (!formData.credit_card_id) {
          alert('Selecione o cartão')
          return
        }

        if (!formData.invoice_id) {
          alert('Selecione a fatura')
          return
        }

        const amount = formData.amount.trim() === '' ? undefined : parseFloat(formData.amount)

        await api.payInvoice(formData.invoice_id, {
          amount,
          payment_method: 'Dinheiro'
        })

        loadData()
        setShowForm(false)
        setCardInvoices([])
        setFormData({
          type: 'card_expense',
          description: '',
          amount: '',
          category_id: '',
          credit_card_id: '',
          invoice_id: '',
          installments: '1',
          day_of_month: '1',
          transaction_date: new Date().toISOString().split('T')[0]
        })
        alert('Pagamento registrado!')
      } catch (error: any) {
        alert(error.message || 'Erro ao pagar fatura')
      }
      return
    }

    try {
      let amount = parseFloat(formData.amount)
      const installments = parseInt(formData.installments)

      // Se o usuário digitou o valor da parcela, calcular o total
      // MAS só faz isso na criação, não na edição!
      if (!editingId && (formData.type === 'card_expense' || formData.type === 'recurring_bill_limited') && amountMode === 'installment' && installments > 1) {
        amount = amount * installments
      }

      const data = {
        ...formData,
        amount,
        installments: editingId ? 1 : installments, // Na edição, não passa parcelas
        credit_card_id: (formData.type === 'card_expense' || formData.type === 'card_subscription') ? formData.credit_card_id : undefined,
        category_id: formData.category_id || undefined
      }

      if (editingId) {
        await api.updateTransaction(editingId, data)
      } else if (formData.type === 'card_subscription') {
        // Criar assinatura de cartão
        await api.createCardSubscription({
          description: formData.description,
          amount: amount,
          credit_card_id: formData.credit_card_id,
          category_id: formData.category_id || undefined,
          day_of_month: parseInt(formData.day_of_month)
        })
      } else {
        await api.createTransaction(data)
      }

      setShowForm(false)
      setEditingId(null)
      setAmountMode('total')
      setFormData({
        type: 'card_expense',
        description: '',
        amount: '',
        category_id: '',
        credit_card_id: '',
        invoice_id: '',
        installments: '1',
        day_of_month: '1',
        transaction_date: new Date().toISOString().split('T')[0]
      })
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao salvar transação')
    }
  }

  const handleEdit = (t: Transaction) => {
    setEditingId(t.id)
    setAmountMode('total')
    // Limpar descrição para edição (remover sufixo de parcela)
    let cleanDescription = t.description
      .replace(/\s*\(\d+x\)$/, '')
      .replace(/\s*\(\d+\/\d+\)$/, '')

    setFormData({
      type: t.type,
      description: cleanDescription,
      amount: t.amount.toString(),
      category_id: t.category_id || '',
      credit_card_id: t.credit_card_id || '',
      invoice_id: '',
      installments: '1', // Não permite mudar parcelas na edição
      day_of_month: '1',
      transaction_date: t.transaction_date.split('T')[0]
    })
    setShowForm(true)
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

      // Selecionar automaticamente parcelas futuras (data > hoje)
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
      // Calcular desconto se informado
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

  const toggleInstallment = (num: number) => {
    setSelectedInstallments(prev =>
      prev.includes(num)
        ? prev.filter(n => n !== num)
        : [...prev, num].sort((a, b) => a - b)
    )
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

      <div className="max-w-7xl mx-auto px-4 py-8">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-3xl font-bold">Transações</h2>
          <button
            onClick={() => {
              setEditingId(null)
              setAmountMode('total')
              setFormData({
                type: 'card_expense',
                description: '',
                amount: '',
                category_id: '',
                credit_card_id: '',
                invoice_id: '',
                installments: '1',
                day_of_month: '1',
                transaction_date: new Date().toISOString().split('T')[0]
              })
              setShowForm(!showForm)
            }}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
          >
            {showForm ? 'Cancelar' : '+ Nova Transação'}
          </button>
        </div>

        {showForm && (
          <div className="bg-white p-6 rounded-lg shadow-md mb-6">
            <h3 className="text-xl font-semibold mb-4">
              {editingId ? 'Editar Transação' : 'Nova Transação'}
            </h3>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2">Tipo</label>
                <select
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  className="w-full px-4 py-2 border rounded-lg"
                >
                  <option value="card_expense">Gasto no Cartão</option>
                  <option value="card_subscription">💳 Assinatura de Cartão (Netflix, etc)</option>
                  <option value="card_payment">💸 Antecipar Cartão</option>
                  <option value="one_time_bill">Conta Avulsa</option>
                  <option value="recurring_bill">Conta Recorrente</option>
                  <option value="recurring_bill_limited">Conta Recorrente Limitada</option>
                  <option value="variable_income">💰 Renda Pontual (Caixinha, etc)</option>
                </select>
              </div>

              {formData.type === 'card_payment' ? (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-2">Cartão</label>
                    <select
                      value={formData.credit_card_id}
                      onChange={async (e) => {
                        const cardId = e.target.value
                        setFormData({ ...formData, credit_card_id: cardId, invoice_id: '' })
                        if (cardId) {
                          const invoices = await api.getInvoices(cardId)
                          setCardInvoices(invoices.filter((inv: any) => inv.status !== 'paid'))
                        } else {
                          setCardInvoices([])
                        }
                      }}
                      className="w-full px-4 py-2 border rounded-lg"
                      required
                    >
                      <option value="">Selecione...</option>
                      {cards.map(card => (
                        <option key={card.id} value={card.id}>{card.name}</option>
                      ))}
                    </select>
                  </div>

                  {formData.credit_card_id && (
                    <div>
                      <label className="block text-sm font-medium mb-2">Fatura</label>
                      <select
                        value={formData.invoice_id}
                        onChange={(e) => setFormData({ ...formData, invoice_id: e.target.value })}
                        className="w-full px-4 py-2 border rounded-lg"
                        required
                      >
                        <option value="">Selecione...</option>
                        {cardInvoices.map((inv: any) => {
                          const monthNames = ['', 'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
                          const total = inv.status === 'open' && inv.current_amount !== undefined
                            ? inv.current_amount
                            : inv.total_amount
                          return (
                            <option key={inv.id} value={inv.id}>
                              {monthNames[inv.reference_month]}/{inv.reference_year} - {inv.status === 'open' ? 'Aberta' : inv.status === 'closed' ? 'Fechada' : 'Paga'} - {total ? `R$ ${total.toFixed(2)}` : 'R$ 0,00'}
                            </option>
                          )
                        })}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium mb-2">Valor do Pagamento (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.amount}
                      onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                      placeholder="Deixe vazio para pagar tudo que falta"
                      className="w-full px-4 py-2 border rounded-lg"
                    />
                    <p className="text-xs text-gray-500 mt-1">Deixe vazio para pagar o saldo devedor da fatura</p>
                  </div>
                </>
              ) : (
                <>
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
                    <label className="block text-sm font-medium mb-2">
                      {editingId
                        ? 'Valor (R$)'
                        : (formData.type === 'card_expense' || formData.type === 'recurring_bill_limited') && parseInt(formData.installments) > 1
                          ? (amountMode === 'total' ? 'Valor Total (R$)' : 'Valor da Parcela (R$)')
                          : 'Valor (R$)'
                      }
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.amount}
                      onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                      className="w-full px-4 py-2 border rounded-lg"
                      required
                    />
                    {editingId && (
                      <p className="text-xs text-gray-500 mt-1">Valor desta transação específica</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium mb-2">Data</label>
                    <input
                      type="date"
                      value={formData.transaction_date}
                      onChange={(e) => setFormData({ ...formData, transaction_date: e.target.value })}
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

                  {formData.type === 'card_expense' && (
                    <>
                      <div>
                        <label className="block text-sm font-medium mb-2">Cartão</label>
                        <select
                          value={formData.credit_card_id}
                          onChange={(e) => setFormData({ ...formData, credit_card_id: e.target.value })}
                          className="w-full px-4 py-2 border rounded-lg"
                          required
                          disabled={!!editingId}
                        >
                          <option value="">Selecione...</option>
                          {cards.map(card => (
                            <option key={card.id} value={card.id}>{card.name}</option>
                          ))}
                        </select>
                        {editingId && (
                          <p className="text-xs text-gray-500 mt-1">Cartão não pode ser alterado na edição</p>
                        )}
                      </div>
                    </>
                  )}

                  {formData.type === 'card_subscription' && (
                    <>
                      <div>
                        <label className="block text-sm font-medium mb-2">Cartão</label>
                        <select
                          value={formData.credit_card_id}
                          onChange={(e) => setFormData({ ...formData, credit_card_id: e.target.value })}
                          className="w-full px-4 py-2 border rounded-lg"
                          required
                        >
                          <option value="">Selecione...</option>
                          {cards.map(card => (
                            <option key={card.id} value={card.id}>{card.name}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-medium mb-2">Dia do mês da cobrança</label>
                        <input
                          type="number"
                          min="1"
                          max="31"
                          value={formData.day_of_month || '1'}
                          onChange={(e) => setFormData({ ...formData, day_of_month: e.target.value })}
                          className="w-full px-4 py-2 border rounded-lg"
                          required
                        />
                        <p className="text-xs text-gray-500 mt-1">Dia que cobra na fatura (ex: 10 para dia 10)</p>
                      </div>

                      <div className="md:col-span-2 bg-blue-50 p-3 rounded-lg text-sm text-blue-800">
                        💡 Assinaturas como Netflix, Spotify serão cobradas automaticamente todo mês neste dia.
                      </div>
                    </>
                  )}

                  {(formData.type === 'card_expense' || formData.type === 'recurring_bill_limited') && !editingId && (
                        <>
                          <div>
                            <label className="block text-sm font-medium mb-2">Parcelas</label>
                            <input
                              type="number"
                              min="1"
                              max="99"
                              value={formData.installments}
                              onChange={(e) => setFormData({ ...formData, installments: e.target.value })}
                              className="w-full px-4 py-2 border rounded-lg"
                            />
                          </div>

                          {parseInt(formData.installments) > 1 && (
                            <div className="md:col-span-2">
                              <label className="block text-sm font-medium mb-2">O valor digitado é:</label>
                              <div className="flex gap-4">
                                <label className="flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="radio"
                                    name="amountMode"
                                    checked={amountMode === 'total'}
                                    onChange={() => setAmountMode('total')}
                                    className="w-4 h-4"
                                  />
                                  <span>Valor total</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer">
                                  <input
                                    type="radio"
                                    name="amountMode"
                                    checked={amountMode === 'installment'}
                                    onChange={() => setAmountMode('installment')}
                                    className="w-4 h-4"
                                  />
                                  <span>Valor da parcela</span>
                                </label>
                              </div>
                              {previewInstallment && formData.amount && (
                                <p className="text-sm text-blue-600 mt-2 font-medium">
                                  {amountMode === 'total'
                                    ? (() => {
                                        const totalCents = Math.round(parseFloat(formData.amount) * 100)
                                        const parcelas = parseInt(formData.installments)
                                        const baseCents = Math.floor(totalCents / parcelas)
                                        const resto = totalCents - baseCents * parcelas
                                        const base = (baseCents / 100).toFixed(2)
                                        if (resto > 0) {
                                          const primeira = ((baseCents + resto) / 100).toFixed(2)
                                          return `1ª parcela R$ ${primeira} | ${parcelas - 1}x de R$ ${base}`
                                        }
                                        return `${parcelas}x de R$ ${base}`
                                      })()
                                    : `Total: R$ ${previewInstallment.toFixed(2)} (${formData.installments}x de R$ ${parseFloat(formData.amount).toFixed(2)})`
                                  }
                                </p>
                              )}
                            </div>
                          )}
                        </>
                      )}
                </>
              )}

              {editingId && (
                <div className="md:col-span-2 bg-yellow-50 p-3 rounded-lg text-sm text-yellow-800">
                  Ao editar descrição ou categoria, todas as parcelas serão atualizadas automaticamente.
                </div>
              )}

              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700"
                >
                  {formData.type === 'card_payment'
                    ? 'Pagar Fatura'
                    : (editingId ? 'Atualizar' : 'Criar') + ' Transação'
                  }
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="bg-white rounded-lg shadow-md">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Data</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Descrição</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Categoria</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Cartão</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Valor</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {/* Combinar transações e pagamentos, ordenar por data */}
                {[...transactions, ...invoicePayments.map(p => ({
                  id: p.id,
                  transaction_date: p.payment_date,
                  description: `Pagamento Fatura ${p.reference_month}/${p.reference_year}`,
                  category_name: '-',
                  credit_card_name: p.credit_card_name || '-',
                  amount: p.amount,
                  type: 'payment',
                  installments: null
                }))].sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime()).map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm">
                      {formatDateBR(t.transaction_date)}
                    </td>
                    <td className="px-6 py-4 text-sm font-medium">
                      {t.description}
                      {(t as any).notes && (
                        <span className="block text-xs text-gray-400 font-normal truncate max-w-[300px]" title={(t as any).notes}>{(t as any).notes}</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">{t.category_name || '-'}</td>
                    <td className="px-6 py-4 text-sm text-gray-500">{t.credit_card_name || '-'}</td>
                    <td className={`px-6 py-4 text-sm text-right font-semibold ${
                      t.type === 'payment' || t.type.includes('income') ? 'text-green-600' : 'text-red-600'
                    }`}>
                      {t.type === 'payment' || t.type.includes('income') ? '+' : '-'}R$ {t.amount.toFixed(2)}
                    </td>
                    <td className="px-6 py-4 text-sm text-right whitespace-nowrap">
                      {t.type === 'payment' ? (
                        <button
                          onClick={() => {
                            if (confirm('Deletar este pagamento?')) {
                              api.deleteInvoicePayment(t.id).then(() => loadData())
                            }
                          }}
                          className="text-red-600 hover:underline"
                        >
                          Deletar
                        </button>
                      ) : (
                        <>
                          {t.installments && t.installments > 1 && (
                            <button
                              onClick={() => handleOpenAdvance(t as any)}
                              className="text-purple-600 hover:underline mr-3"
                            >
                              Adiantar
                            </button>
                          )}
                          <button
                            onClick={() => handleEdit(t as any)}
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
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Modal de Adiantamento */}
      {showAdvanceModal && advanceInfo && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4 max-h-[80vh] overflow-y-auto">
            <h3 className="text-xl font-bold mb-4">Adiantar Parcelas</h3>

            {advanceInfo.currentInvoice && (
              <div className={`p-3 rounded mb-4 ${
                advanceInfo.currentInvoice.status === 'open'
                  ? 'bg-green-50 border border-green-200'
                  : 'bg-yellow-50 border border-yellow-200'
              }`}>
                <p className="text-sm font-medium">
                  {advanceInfo.currentInvoice.status === 'open' ? (
                    <>
                      Fatura aberta - fecha em{' '}
                      <span className="font-bold">
                        {formatDateBR(advanceInfo.currentInvoice.closingDate)}
                      </span>
                    </>
                  ) : (
                    <>
                      Fatura atual já fechou. Parcelas irão para a próxima fatura.
                    </>
                  )}
                </p>
              </div>
            )}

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
    </div>
  )
}
