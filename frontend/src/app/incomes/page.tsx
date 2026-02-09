'use client'

import { useState, useEffect } from 'react'
import { api } from '@/lib/api'
import { formatDateBR } from '@/lib/utils'
import { useRouter } from 'next/navigation'
import Menu from '@/components/Menu'

interface RecurringIncome {
  id: string
  description: string
  amount: number
  category_id: string | null
  category_name?: string
  day_of_month: number | null
  day_type: 'fixed' | 'business_day'
  business_day_number: number | null
  is_active: boolean
  start_date: string
  end_date: string | null
}

interface Category {
  id: string
  name: string
}

export default function IncomesPage() {
  const router = useRouter()
  const [incomes, setIncomes] = useState<RecurringIncome[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [showOneTimeForm, setShowOneTimeForm] = useState(false)
  const [user, setUser] = useState<any>(null)
  const [editingId, setEditingId] = useState<string | null>(null)

  const [formData, setFormData] = useState({
    description: '',
    amount: '',
    category_id: '',
    day_type: 'fixed' as 'fixed' | 'business_day',
    day_of_month: '1',
    business_day_number: '5',
    end_date: ''
  })

  const [oneTimeFormData, setOneTimeFormData] = useState({
    description: '',
    amount: '',
    category_id: '',
    transaction_date: new Date().toISOString().split('T')[0]
  })

  useEffect(() => {
    const userData = localStorage.getItem('user')
    if (userData) {
      setUser(JSON.parse(userData))
    }
    loadData()
  }, [])

  const loadData = async () => {
    try {
      const [incomesData, catData] = await Promise.all([
        api.getRecurringIncomes(),
        api.getCategories('income')
      ])
      setIncomes(incomesData.filter((i: RecurringIncome) => i.is_active))
      setCategories(catData)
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
    try {
      const data: any = {
        description: formData.description,
        amount: parseFloat(formData.amount),
        category_id: formData.category_id || undefined,
        day_type: formData.day_type,
        end_date: formData.end_date || undefined
      }

      if (formData.day_type === 'fixed') {
        data.day_of_month = parseInt(formData.day_of_month)
      } else {
        data.business_day_number = parseInt(formData.business_day_number)
      }

      if (editingId) {
        await api.updateRecurringIncome(editingId, data)
      } else {
        await api.createRecurringIncome(data)
      }

      setShowForm(false)
      setEditingId(null)
      setFormData({
        description: '',
        amount: '',
        category_id: '',
        day_type: 'fixed',
        day_of_month: '1',
        business_day_number: '5',
        end_date: ''
      })
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao salvar renda recorrente')
    }
  }

  const handleEdit = (income: RecurringIncome) => {
    setEditingId(income.id)
    setFormData({
      description: income.description,
      amount: income.amount.toString(),
      category_id: income.category_id || '',
      day_type: income.day_type || 'fixed',
      day_of_month: (income.day_of_month || 1).toString(),
      business_day_number: (income.business_day_number || 5).toString(),
      end_date: income.end_date || ''
    })
    setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Tem certeza que deseja desativar esta renda recorrente?')) return

    try {
      await api.deleteRecurringIncome(id)
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao desativar renda recorrente')
    }
  }

  const handleGenerateForMonth = async () => {
    const now = new Date()
    const month = now.getMonth() + 1
    const year = now.getFullYear()

    try {
      const result = await api.generateRecurringIncomeForMonth(month, year)
      alert(result.message || 'Transações geradas com sucesso')
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao gerar transações')
    }
  }

  const handleOneTimeSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api.createTransaction({
        type: 'variable_income',
        description: oneTimeFormData.description,
        amount: parseFloat(oneTimeFormData.amount),
        category_id: oneTimeFormData.category_id || undefined,
        transaction_date: oneTimeFormData.transaction_date
      })

      setShowOneTimeForm(false)
      setOneTimeFormData({
        description: '',
        amount: '',
        category_id: '',
        transaction_date: new Date().toISOString().split('T')[0]
      })
      alert('Renda pontual criada com sucesso!')
    } catch (error: any) {
      alert(error.message || 'Erro ao criar renda pontual')
    }
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value)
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
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-3xl font-bold">Rendas Recorrentes</h2>
          <div className="flex gap-2">
            <button
              onClick={() => {
                setShowOneTimeForm(!showOneTimeForm)
                setShowForm(false)
              }}
              className="bg-purple-600 text-white px-6 py-2 rounded-lg hover:bg-purple-700"
            >
              {showOneTimeForm ? 'Cancelar' : '💰 Renda Pontual'}
            </button>
            <button
              onClick={() => {
                setEditingId(null)
                setShowForm(!showForm)
                setShowOneTimeForm(false)
              }}
              className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
            >
              {showForm ? 'Cancelar' : '+ Nova Renda'}
            </button>
          </div>
        </div>

        <p className="text-gray-600 mb-6">
          Configure suas rendas fixas (salário, aluguel, etc) que serão geradas automaticamente todo mês.
        </p>

        {showForm && (
          <div className="bg-white p-6 rounded-lg shadow-md mb-6">
            <h3 className="text-xl font-semibold mb-4">
              {editingId ? 'Editar Renda Recorrente' : 'Nova Renda Recorrente'}
            </h3>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2">Descrição</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Ex: Salário, Aluguel..."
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
                <label className="block text-sm font-medium mb-2">Tipo de Data</label>
                <select
                  value={formData.day_type}
                  onChange={(e) => setFormData({ ...formData, day_type: e.target.value as 'fixed' | 'business_day' })}
                  className="w-full px-4 py-2 border rounded-lg"
                >
                  <option value="fixed">Dia fixo do mês</option>
                  <option value="business_day">Dia útil do mês</option>
                </select>
              </div>

              {formData.day_type === 'fixed' ? (
                <div>
                  <label className="block text-sm font-medium mb-2">Dia do Mês</label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={formData.day_of_month}
                    onChange={(e) => setFormData({ ...formData, day_of_month: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    required
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-sm font-medium mb-2">Qual dia útil?</label>
                  <input
                    type="number"
                    min="1"
                    max="23"
                    value={formData.business_day_number}
                    onChange={(e) => setFormData({ ...formData, business_day_number: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    required
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Ex: 5 = 5º dia útil do mês
                  </p>
                </div>
              )}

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
                <label className="block text-sm font-medium mb-2">Data Final (opcional)</label>
                <input
                  type="date"
                  value={formData.end_date}
                  onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                  className="w-full px-4 py-2 border rounded-lg"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700"
                >
                  {editingId ? 'Atualizar' : 'Criar'} Renda Recorrente
                </button>
              </div>
            </form>
          </div>
        )}

        {showOneTimeForm && (
          <div className="bg-purple-50 p-6 rounded-lg shadow-md mb-6 border-2 border-purple-200">
            <h3 className="text-xl font-semibold mb-4 text-purple-800">
              💰 Nova Renda Pontual
            </h3>
            <p className="text-sm text-purple-600 mb-4">
              Para dinheiro extra, caixinha, bônus pontuais, etc.
            </p>
            <form onSubmit={handleOneTimeSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2">Descrição</label>
                <input
                  type="text"
                  value={oneTimeFormData.description}
                  onChange={(e) => setOneTimeFormData({ ...oneTimeFormData, description: e.target.value })}
                  placeholder="Ex: Dinheiro na caixinha, Bônus..."
                  className="w-full px-4 py-2 border rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Valor (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={oneTimeFormData.amount}
                  onChange={(e) => setOneTimeFormData({ ...oneTimeFormData, amount: e.target.value })}
                  className="w-full px-4 py-2 border rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Data</label>
                <input
                  type="date"
                  value={oneTimeFormData.transaction_date}
                  onChange={(e) => setOneTimeFormData({ ...oneTimeFormData, transaction_date: e.target.value })}
                  className="w-full px-4 py-2 border rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Categoria</label>
                <select
                  value={oneTimeFormData.category_id}
                  onChange={(e) => setOneTimeFormData({ ...oneTimeFormData, category_id: e.target.value })}
                  className="w-full px-4 py-2 border rounded-lg"
                >
                  <option value="">Sem categoria</option>
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full bg-purple-600 text-white py-2 rounded-lg hover:bg-purple-700"
                >
                  Criar Renda Pontual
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
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Dia</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Descrição</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Valor</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Categoria</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Período</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {incomes.map((income) => (
                  <tr key={income.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      {income.day_type === 'business_day'
                        ? `${income.business_day_number}º dia útil`
                        : `Dia ${income.day_of_month}`
                      }
                    </td>
                    <td className="px-6 py-4 text-sm font-medium">{income.description}</td>
                    <td className="px-6 py-4 text-sm font-semibold text-green-600">
                      {formatCurrency(income.amount)}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {income.category_name || categories.find(c => c.id === income.category_id)?.name || '-'}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {formatDateBR(income.start_date)}
                      {income.end_date && ` até ${formatDateBR(income.end_date)}`}
                    </td>
                    <td className="px-6 py-4 text-sm text-right">
                      <button
                        onClick={() => handleEdit(income)}
                        className="text-blue-600 hover:underline mr-3"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => handleDelete(income.id)}
                        className="text-red-600 hover:underline"
                      >
                        Desativar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {incomes.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-500">Nenhuma renda recorrente configurada</p>
            <button
              onClick={() => setShowForm(true)}
              className="mt-4 text-blue-600 hover:underline"
            >
              Adicionar primeira renda recorrente
            </button>
          </div>
        )}
      </main>
    </div>
  )
}
