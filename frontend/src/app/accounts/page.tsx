'use client'

import { useState, useEffect } from 'react'
import { api } from '@/lib/api'
import { useRouter } from 'next/navigation'
import Menu from '@/components/Menu'

interface BankAccount {
  id: string
  name: string
  bank_name: string | null
  account_type: 'checking' | 'savings' | 'investment' | null
  initial_balance: number | null
}

const ACCOUNT_TYPES = {
  checking: 'Conta Corrente',
  savings: 'Poupança',
  investment: 'Investimento'
}

const BANKS = [
  'Nubank', 'Itaú', 'Bradesco', 'Santander', 'Banco do Brasil',
  'Caixa', 'Inter', 'C6 Bank', 'BTG', 'XP', 'PicPay', 'Mercado Pago', 'Outro'
]

export default function AccountsPage() {
  const router = useRouter()
  const [accounts, setAccounts] = useState<BankAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [user, setUser] = useState<any>(null)
  const [editingId, setEditingId] = useState<string | null>(null)

  const [formData, setFormData] = useState({
    name: '',
    bank_name: '',
    account_type: 'checking' as 'checking' | 'savings' | 'investment',
    initial_balance: ''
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
      const data = await api.getAccounts()
      setAccounts(data)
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
      const data = {
        name: formData.name,
        bank_name: formData.bank_name || undefined,
        account_type: formData.account_type,
        initial_balance: formData.initial_balance ? parseFloat(formData.initial_balance) : undefined
      }

      if (editingId) {
        await api.updateAccount(editingId, data)
      } else {
        await api.createAccount(data)
      }

      setShowForm(false)
      setEditingId(null)
      setFormData({ name: '', bank_name: '', account_type: 'checking', initial_balance: '' })
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao salvar conta')
    }
  }

  const handleEdit = (account: BankAccount) => {
    setEditingId(account.id)
    setFormData({
      name: account.name,
      bank_name: account.bank_name || '',
      account_type: account.account_type || 'checking',
      initial_balance: account.initial_balance?.toString() || ''
    })
    setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir esta conta?')) return

    try {
      await api.deleteAccount(id)
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao excluir conta')
    }
  }

  const formatCurrency = (value: number | null) => {
    if (value === null) return '-'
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
          <h2 className="text-3xl font-bold">Contas Bancárias</h2>
          <button
            onClick={() => {
              setEditingId(null)
              setFormData({ name: '', bank_name: '', account_type: 'checking', initial_balance: '' })
              setShowForm(!showForm)
            }}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
          >
            {showForm ? 'Cancelar' : '+ Nova Conta'}
          </button>
        </div>

        {showForm && (
          <div className="bg-white p-6 rounded-lg shadow-md mb-6">
            <h3 className="text-xl font-semibold mb-4">
              {editingId ? 'Editar Conta' : 'Nova Conta'}
            </h3>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2">Nome da Conta</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ex: Conta Principal, Reserva..."
                  className="w-full px-4 py-2 border rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Banco</label>
                <select
                  value={formData.bank_name}
                  onChange={(e) => setFormData({ ...formData, bank_name: e.target.value })}
                  className="w-full px-4 py-2 border rounded-lg"
                >
                  <option value="">Selecione...</option>
                  {BANKS.map(bank => (
                    <option key={bank} value={bank}>{bank}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Tipo de Conta</label>
                <select
                  value={formData.account_type}
                  onChange={(e) => setFormData({ ...formData, account_type: e.target.value as any })}
                  className="w-full px-4 py-2 border rounded-lg"
                >
                  <option value="checking">Conta Corrente</option>
                  <option value="savings">Poupança</option>
                  <option value="investment">Investimento</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Saldo Inicial (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.initial_balance}
                  onChange={(e) => setFormData({ ...formData, initial_balance: e.target.value })}
                  placeholder="0.00"
                  className="w-full px-4 py-2 border rounded-lg"
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700"
                >
                  {editingId ? 'Atualizar' : 'Criar'} Conta
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((account) => (
            <div
              key={account.id}
              className="bg-white p-6 rounded-lg shadow-md"
            >
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="font-bold text-lg">{account.name}</h3>
                  {account.bank_name && (
                    <p className="text-gray-500 text-sm">{account.bank_name}</p>
                  )}
                </div>
                <span className="text-xs bg-gray-100 px-2 py-1 rounded">
                  {ACCOUNT_TYPES[account.account_type || 'checking']}
                </span>
              </div>

              <div className="mb-4">
                <p className="text-sm text-gray-500">Saldo Inicial</p>
                <p className="text-2xl font-bold text-blue-600">
                  {formatCurrency(account.initial_balance)}
                </p>
              </div>

              <div className="flex gap-2 pt-4 border-t">
                <button
                  onClick={() => handleEdit(account)}
                  className="flex-1 text-center text-blue-600 hover:underline text-sm py-2"
                >
                  Editar
                </button>
                <button
                  onClick={() => handleDelete(account.id)}
                  className="flex-1 text-center text-red-600 hover:underline text-sm py-2"
                >
                  Excluir
                </button>
              </div>
            </div>
          ))}
        </div>

        {accounts.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-500">Nenhuma conta bancária cadastrada</p>
            <button
              onClick={() => setShowForm(true)}
              className="mt-4 text-blue-600 hover:underline"
            >
              Adicionar primeira conta
            </button>
          </div>
        )}
      </main>
    </div>
  )
}
