'use client'

import { useState, useEffect } from 'react'
import { api } from '@/lib/api'
import { useRouter } from 'next/navigation'
import Menu from '@/components/Menu'

interface Card {
  id: string
  name: string
  brand: string | null
  credit_limit: number | null
  closing_day: number
  due_day: number
  is_active: boolean
  whatsapp_alias: string | null
}

export default function CardsPage() {
  const router = useRouter()
  const [cards, setCards] = useState<Card[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [user, setUser] = useState<any>(null)
  const [editingAlias, setEditingAlias] = useState<string | null>(null)
  const [newAlias, setNewAlias] = useState('')

  const [formData, setFormData] = useState({
    name: '',
    brand: '',
    credit_limit: '',
    closing_day: '',
    due_day: ''
  })

  useEffect(() => {
    const userData = localStorage.getItem('user')
    if (userData) {
      setUser(JSON.parse(userData))
    }
    loadCards()
  }, [])

  const loadCards = async () => {
    try {
      const data = await api.getCards()
      setCards(data)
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
      await api.createCard({
        name: formData.name,
        brand: formData.brand || undefined,
        credit_limit: formData.credit_limit ? parseFloat(formData.credit_limit) : undefined,
        closing_day: parseInt(formData.closing_day),
        due_day: parseInt(formData.due_day)
      })
      setShowForm(false)
      setFormData({ name: '', brand: '', credit_limit: '', closing_day: '', due_day: '' })
      loadCards()
    } catch (error: any) {
      alert(error.message || 'Erro ao criar cartão')
    }
  }

  const handleUpdateAlias = async (cardId: string) => {
    try {
      await api.updateCardAlias(cardId, newAlias)

      // Atualizar localmente
      setCards(cards.map(card =>
        card.id === cardId ? { ...card, whatsapp_alias: newAlias || null } : card
      ))

      setEditingAlias(null)
      setNewAlias('')
    } catch (error: any) {
      alert(error.message || 'Erro ao atualizar alias')
    }
  }

  const startEditingAlias = (card: Card) => {
    setEditingAlias(card.id)
    setNewAlias(card.whatsapp_alias || '')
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
          <h2 className="text-3xl font-bold">Cartões de Crédito</h2>
          <button
            onClick={() => setShowForm(!showForm)}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
          >
            {showForm ? 'Cancelar' : '+ Novo Cartão'}
          </button>
        </div>

        {showForm && (
          <div className="bg-white p-6 rounded-lg shadow-md mb-6">
            <h3 className="text-xl font-semibold mb-4">Novo Cartão</h3>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2">Nome do Cartão</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ex: Nubank, Itau..."
                  className="w-full px-4 py-2 border rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Bandeira</label>
                <input
                  type="text"
                  value={formData.brand}
                  onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
                  placeholder="Ex: Visa, Mastercard..."
                  className="w-full px-4 py-2 border rounded-lg"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Limite (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={formData.credit_limit}
                  onChange={(e) => setFormData({ ...formData, credit_limit: e.target.value })}
                  className="w-full px-4 py-2 border rounded-lg"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Dia de Fechamento</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={formData.closing_day}
                  onChange={(e) => setFormData({ ...formData, closing_day: e.target.value })}
                  className="w-full px-4 py-2 border rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Dia de Vencimento</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={formData.due_day}
                  onChange={(e) => setFormData({ ...formData, due_day: e.target.value })}
                  className="w-full px-4 py-2 border rounded-lg"
                  required
                />
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="w-full bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700"
                >
                  Criar Cartão
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {cards.map((card) => (
            <div key={card.id} className="bg-white rounded-lg shadow-md p-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-xl font-bold">{card.name}</h3>
                  <p className="text-sm text-gray-500">{card.brand || 'Sem bandeira'}</p>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs ${
                  card.is_active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'
                }`}>
                  {card.is_active ? 'Ativo' : 'Inativo'}
                </span>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Limite:</span>
                  <span className="font-semibold">
                    {card.credit_limit ? `R$ ${card.credit_limit.toFixed(2)}` : 'Não definido'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Fechamento:</span>
                  <span className="font-semibold">Dia {card.closing_day}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Vencimento:</span>
                  <span className="font-semibold">Dia {card.due_day}</span>
                </div>

                {/* Alias WhatsApp */}
                <div className="pt-2 border-t">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-gray-500 text-xs">📱 Alias:</span>
                      {editingAlias === card.id ? (
                        <div className="flex gap-1 flex-1">
                          <input
                            type="text"
                            value={newAlias}
                            onChange={(e) => setNewAlias(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                            placeholder="@nubank"
                            className="text-xs px-2 py-1 border rounded flex-1"
                            autoFocus
                            onKeyPress={(e) => {
                              if (e.key === 'Enter') handleUpdateAlias(card.id)
                              if (e.key === 'Escape') {
                                setEditingAlias(null)
                                setNewAlias('')
                              }
                            }}
                          />
                          <button
                            onClick={() => handleUpdateAlias(card.id)}
                            className="px-2 py-1 bg-green-600 text-white text-xs rounded hover:bg-green-700"
                          >
                            ✓
                          </button>
                          <button
                            onClick={() => {
                              setEditingAlias(null)
                              setNewAlias('')
                            }}
                            className="px-2 py-1 bg-gray-300 text-gray-700 text-xs rounded hover:bg-gray-400"
                          >
                            ✗
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">
                            {card.whatsapp_alias ? `@${card.whatsapp_alias}` : 'Não configurado'}
                          </span>
                          <button
                            onClick={() => startEditingAlias(card)}
                            className="text-blue-600 hover:text-blue-800 text-xs"
                            title="Editar alias"
                          >
                            ✏️
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  {editingAlias !== card.id && card.whatsapp_alias && (
                    <p className="text-xs text-gray-400 mt-1">Use: #cartao 150 descricao @{card.whatsapp_alias}</p>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-4 border-t flex gap-2">
                <a
                  href={`/cards/${card.id}/invoices`}
                  className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50 text-sm text-center"
                >
                  Ver Faturas
                </a>
              </div>
            </div>
          ))}
        </div>

        {cards.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-500">Nenhum cartão cadastrado</p>
            <button
              onClick={() => setShowForm(true)}
              className="mt-4 text-blue-600 hover:underline"
            >
              Adicionar primeiro cartão
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
