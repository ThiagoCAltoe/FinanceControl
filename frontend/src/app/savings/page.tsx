'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { api } from '@/lib/api'
import Menu from '@/components/Menu'

export default function SavingsPage() {
  const router = useRouter()
  const [user, setUser] = useState<any>(null)
  const [boxes, setBoxes] = useState<any[]>([])
  const [movements, setMovements] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newBoxData, setNewBoxData] = useState({ name: '', type: 'goal' as 'available' | 'goal', target_amount: '' })

  useEffect(() => {
    const userData = localStorage.getItem('user')
    if (userData) setUser(JSON.parse(userData))
    const token = localStorage.getItem('token')
    if (!token) { router.push('/auth/login'); return }
    loadData()
  }, [])

  const loadData = async () => {
    try {
      const [boxesData, movementsData] = await Promise.all([
        api.getSavingsBoxes(),
        api.getSavingsMovements(),
      ])
      setBoxes(boxesData)
      setMovements(movementsData)
    } catch (error: any) {
      if (error.message?.includes('não autenticado')) router.push('/auth/login')
      else console.error('Erro:', error)
    } finally {
      setLoading(false)
    }
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
  }

  const handleCreateBox = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api.createSavingsBox({
        name: newBoxData.name,
        type: newBoxData.type,
        target_amount: newBoxData.target_amount ? parseFloat(newBoxData.target_amount) : undefined,
      })
      setShowCreateModal(false)
      setNewBoxData({ name: '', type: 'goal', target_amount: '' })
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao criar caixinha')
    }
  }

  const handleDeleteBox = async (id: string, name: string) => {
    if (!confirm(`Excluir a caixinha "${name}"?`)) return
    try {
      await api.deleteSavingsBox(id)
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao excluir')
    }
  }

  const handleAddToBox = async (boxId: string) => {
    const valor = prompt('Valor (negativo pra retirar):')
    if (!valor) return
    const desc = prompt('Descrição:') || 'Ajuste manual'
    const now = new Date()
    try {
      await api.addSavingsMovement({
        savings_box_id: boxId,
        amount: parseFloat(valor),
        description: desc,
        reference_month: now.getMonth() + 1,
        reference_year: now.getFullYear(),
      })
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro')
    }
  }

  const handleDeleteMovement = async (id: string) => {
    if (!confirm('Excluir este movimento?')) return
    try {
      await api.deleteSavingsMovement(id)
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro ao excluir')
    }
  }

  const handleTransferBetweenBoxes = async (fromBox: any) => {
    const targetBox = boxes.find(b => b.id !== fromBox.id)
    if (!targetBox) { alert('Crie outra caixinha primeiro'); return }

    const boxOptions = boxes.filter(b => b.id !== fromBox.id)
    const targetName = prompt(`Transferir de "${fromBox.name}" para qual caixinha?\n${boxOptions.map((b: any, i: number) => `${i + 1}. ${b.name}`).join('\n')}\n\nDigite o número:`)
    if (!targetName) return
    const targetIdx = parseInt(targetName) - 1
    if (isNaN(targetIdx) || targetIdx < 0 || targetIdx >= boxOptions.length) { alert('Opção inválida'); return }

    const target = boxOptions[targetIdx]
    const valor = prompt(`Valor a transferir de "${fromBox.name}" para "${target.name}":`)
    if (!valor) return

    const amount = parseFloat(valor)
    if (isNaN(amount) || amount <= 0) { alert('Valor inválido'); return }

    const now = new Date()
    const desc = `Transferência: ${fromBox.name} → ${target.name}`

    try {
      // Retirar de uma
      await api.addSavingsMovement({
        savings_box_id: fromBox.id,
        amount: -amount,
        description: desc,
        reference_month: now.getMonth() + 1,
        reference_year: now.getFullYear(),
      })
      // Depositar na outra
      await api.addSavingsMovement({
        savings_box_id: target.id,
        amount: amount,
        description: desc,
        reference_month: now.getMonth() + 1,
        reference_year: now.getFullYear(),
      })
      loadData()
    } catch (error: any) {
      alert(error.message || 'Erro na transferência')
    }
  }

  const getMonthName = (m: number) => {
    const names = ['', 'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
    return names[m] || ''
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-xl">Carregando...</div>
      </div>
    )
  }

  const defaultBox = boxes.find((b: any) => b.is_default)
  const otherBoxes = boxes.filter((b: any) => !b.is_default)
  const availableTotal = boxes.filter((b: any) => b.type === 'available').reduce((sum: number, b: any) => sum + b.balance, 0)
  const goalTotal = boxes.filter((b: any) => b.type === 'goal').reduce((sum: number, b: any) => sum + b.balance, 0)

  return (
    <div className="min-h-screen bg-gray-50">
      <Menu userName={user?.name} />

      <main className="max-w-4xl mx-auto px-4 py-8">
        <div className="mb-6">
          <Link href="/dashboard" className="text-blue-600 hover:underline">
            &larr; Voltar ao Dashboard
          </Link>
        </div>

        <div className="flex justify-between items-center mb-6">
          <h1 className="text-3xl font-bold">Caixinhas</h1>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
          >
            Nova Caixinha
          </button>
        </div>

        {/* Resumo */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          <div className="bg-white p-6 rounded-lg shadow border-l-4 border-green-500">
            <h3 className="text-sm text-gray-600 mb-1">Total Disponível</h3>
            <p className="text-2xl font-bold text-green-600">{formatCurrency(availableTotal)}</p>
            <p className="text-xs text-gray-500 mt-1">Conta no saldo dos meses seguintes</p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow border-l-4 border-purple-500">
            <h3 className="text-sm text-gray-600 mb-1">Total em Objetivos</h3>
            <p className="text-2xl font-bold text-purple-600">{formatCurrency(goalTotal)}</p>
            <p className="text-xs text-gray-500 mt-1">Reservado - não entra nas contas</p>
          </div>
        </div>

        {/* Caixinha Sobras (padrão) */}
        {defaultBox && (
          <div className="p-6 border-2 border-green-300 rounded-lg mb-6 bg-green-50">
            <div className="flex justify-between items-center">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-bold text-xl">{defaultBox.name}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-green-200 text-green-800">Principal</span>
                </div>
                <p className="text-sm text-gray-600">Acumula sobras dos meses. Conta positivamente no saldo futuro.</p>
              </div>
              <div className="flex items-center gap-4">
                <span className={`text-3xl font-bold ${defaultBox.balance >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                  {formatCurrency(defaultBox.balance)}
                </span>
                <button onClick={() => handleAddToBox(defaultBox.id)} className="px-3 py-1.5 bg-white border rounded-lg hover:bg-gray-50 text-sm">+/-</button>
                {otherBoxes.length > 0 && (
                  <button onClick={() => handleTransferBetweenBoxes(defaultBox)} className="px-3 py-1.5 bg-blue-100 text-blue-700 border border-blue-300 rounded-lg hover:bg-blue-200 text-sm">Transferir</button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Outras caixinhas */}
        {otherBoxes.length > 0 && (
          <div className="space-y-4 mb-8">
            {otherBoxes.map((box: any) => (
              <div key={box.id} className={`p-5 border rounded-lg ${box.type === 'goal' ? 'border-purple-200 bg-purple-50' : 'border-blue-200 bg-blue-50'}`}>
                <div className="flex justify-between items-center">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-bold text-lg">{box.name}</span>
                      <span className={`text-xs px-2 py-0.5 rounded ${box.type === 'goal' ? 'bg-purple-200 text-purple-800' : 'bg-blue-200 text-blue-800'}`}>
                        {box.type === 'goal' ? 'Objetivo' : 'Disponível'}
                      </span>
                    </div>
                    {box.type === 'goal' && box.target_amount && (
                      <div className="mt-2 max-w-xs">
                        <div className="flex justify-between text-xs text-gray-600 mb-1">
                          <span>{formatCurrency(box.balance)} de {formatCurrency(box.target_amount)}</span>
                          <span>{Math.round((box.balance / box.target_amount) * 100)}%</span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-3">
                          <div className="bg-purple-600 h-3 rounded-full transition-all" style={{ width: `${Math.min(100, (box.balance / box.target_amount) * 100)}%` }} />
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3 ml-4">
                    <span className={`text-2xl font-bold ${box.balance >= 0 ? (box.type === 'goal' ? 'text-purple-700' : 'text-blue-700') : 'text-red-600'}`}>
                      {formatCurrency(box.balance)}
                    </span>
                    <button onClick={() => handleAddToBox(box.id)} className="px-3 py-1.5 bg-white border rounded-lg hover:bg-gray-50 text-sm">+/-</button>
                    <button onClick={() => handleTransferBetweenBoxes(box)} className="px-3 py-1.5 bg-white border rounded-lg hover:bg-gray-50 text-sm">Transferir</button>
                    <button onClick={() => handleDeleteBox(box.id, box.name)} className="text-red-500 hover:text-red-700 text-sm font-bold">X</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Movimentos recentes */}
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-xl font-bold mb-4">Movimentos Recentes</h2>
          {movements.length === 0 ? (
            <p className="text-gray-500 text-center py-4">Nenhum movimento ainda</p>
          ) : (
            <div className="space-y-2">
              {movements.slice(0, 30).map((mov: any) => (
                <div key={mov.id} className="flex items-center justify-between py-2 px-3 border-b hover:bg-gray-50">
                  <div className="flex-1">
                    <span className="font-medium">{mov.description}</span>
                    <div className="text-xs text-gray-500">
                      {mov.box_name ? mov.box_name : 'Ajuste sobra'} - {getMonthName(mov.reference_month)}/{mov.reference_year}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`font-bold ${mov.amount >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {mov.amount >= 0 ? '+' : ''}{formatCurrency(mov.amount)}
                    </span>
                    <button onClick={() => handleDeleteMovement(mov.id)} className="text-red-400 hover:text-red-600 text-xs">x</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Modal Criar Caixinha */}
        {showCreateModal && (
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
                    placeholder="Impressora 3D, Viagem..."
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
                  <button type="button" onClick={() => setShowCreateModal(false)} className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50">Cancelar</button>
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
