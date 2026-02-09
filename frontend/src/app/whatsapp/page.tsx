'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Menu from '@/components/Menu'
import { api } from '@/lib/api'

export default function WhatsAppPage() {
  const router = useRouter()
  const [user, setUser] = useState<any>(null)
  const [whatsappNumber, setWhatsappNumber] = useState('')
  const [verificationCode, setVerificationCode] = useState('')
  const [step, setStep] = useState<'input' | 'verify' | 'linked'>('input')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    const token = localStorage.getItem('token')
    const userData = localStorage.getItem('user')

    if (!token) {
      router.push('/auth/login')
      return
    }

    if (userData) {
      const parsedUser = JSON.parse(userData)
      setUser(parsedUser)

      // Se já tem número vinculado, mostrar tela de "linked"
      if (parsedUser.whatsapp_number) {
        setWhatsappNumber(parsedUser.whatsapp_number)
        setStep('linked')
      }
    }
  }, [router])

  const handleSendCode = async () => {
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      const cleanNumber = whatsappNumber.replace(/\D/g, '')
      await api.sendWhatsAppCode(cleanNumber)

      setSuccess('Código enviado via WhatsApp! Verifique suas mensagens.')
      setStep('verify')
    } catch (err: any) {
      setError(err.message || 'Erro ao enviar código')
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyCode = async () => {
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      await api.verifyWhatsAppCode(verificationCode)

      setSuccess('Número verificado com sucesso!')

      // Atualizar dados do usuário no localStorage
      const updatedUser = { ...user, whatsapp_number: whatsappNumber }
      localStorage.setItem('user', JSON.stringify(updatedUser))
      setUser(updatedUser)

      setStep('linked')
    } catch (err: any) {
      setError(err.message || 'Código inválido ou expirado')
    } finally {
      setLoading(false)
    }
  }

  const handleUnlink = async () => {
    if (!confirm('Tem certeza que deseja desvincular seu número WhatsApp?')) {
      return
    }

    setLoading(true)
    try {
      await api.unlinkWhatsApp()

      // Atualizar dados do usuário no localStorage
      const updatedUser = { ...user, whatsapp_number: null }
      localStorage.setItem('user', JSON.stringify(updatedUser))
      setUser(updatedUser)

      setWhatsappNumber('')
      setVerificationCode('')
      setStep('input')
      setSuccess('Número desvinculado com sucesso!')
    } catch (err: any) {
      setError(err.message || 'Erro ao desvincular número')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Menu />

      <div className="max-w-4xl mx-auto p-6">
        <h1 className="text-3xl font-bold mb-8">Configuração WhatsApp</h1>

        {/* Card de Configuração */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-6">
          <h2 className="text-xl font-semibold mb-4">Vincular Número</h2>

          {error && (
            <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
              {error}
            </div>
          )}

          {success && (
            <div className="bg-green-100 border border-green-400 text-green-700 px-4 py-3 rounded mb-4">
              {success}
            </div>
          )}

          {step === 'input' && (
            <div>
              <p className="text-gray-600 mb-4">
                Digite seu número WhatsApp (com DDD) para receber o código de verificação.
              </p>
              <input
                type="tel"
                placeholder="27999999999"
                className="w-full px-4 py-2 border rounded mb-4"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                disabled={loading}
              />
              <button
                onClick={handleSendCode}
                disabled={loading || !whatsappNumber}
                className="w-full bg-green-600 text-white py-2 px-4 rounded hover:bg-green-700 disabled:bg-gray-400"
              >
                {loading ? 'Enviando...' : 'Enviar Código'}
              </button>
            </div>
          )}

          {step === 'verify' && (
            <div>
              <p className="text-gray-600 mb-4">
                Digite o código de 6 dígitos que enviamos para <strong>{whatsappNumber}</strong>
              </p>
              <input
                type="text"
                placeholder="123456"
                maxLength={6}
                className="w-full px-4 py-2 border rounded mb-4"
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                disabled={loading}
              />
              <button
                onClick={handleVerifyCode}
                disabled={loading || verificationCode.length !== 6}
                className="w-full bg-green-600 text-white py-2 px-4 rounded hover:bg-green-700 disabled:bg-gray-400 mb-2"
              >
                {loading ? 'Verificando...' : 'Verificar Código'}
              </button>
              <button
                onClick={() => {
                  setStep('input')
                  setVerificationCode('')
                  setError('')
                  setSuccess('')
                }}
                className="w-full bg-gray-200 text-gray-700 py-2 px-4 rounded hover:bg-gray-300"
              >
                Voltar
              </button>
            </div>
          )}

          {step === 'linked' && (
            <div>
              <div className="bg-green-50 border border-green-200 rounded p-4 mb-4">
                <div className="flex items-center">
                  <svg className="w-6 h-6 text-green-600 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <div>
                    <p className="font-semibold text-green-800">Número Vinculado</p>
                    <p className="text-green-700">{whatsappNumber}</p>
                  </div>
                </div>
              </div>
              <button
                onClick={handleUnlink}
                disabled={loading}
                className="w-full bg-red-600 text-white py-2 px-4 rounded hover:bg-red-700 disabled:bg-gray-400"
              >
                {loading ? 'Desvinculando...' : 'Desvincular Número'}
              </button>
            </div>
          )}
        </div>

        {/* Card de Comandos */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-2xl font-semibold mb-4">📱 Comandos WhatsApp</h2>
          <p className="text-gray-600 mb-6">
            Envie mensagens para o WhatsApp do FinControl usando os comandos abaixo:
          </p>

          {/* Registrar Gastos */}
          <div className="mb-6">
            <h3 className="text-lg font-semibold mb-2 text-blue-600">💳 Registrar Gastos</h3>
            <div className="bg-gray-50 p-4 rounded space-y-2">
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#cartao 150 restaurante</code>
                <p className="text-sm text-gray-600 mt-1">Registra R$ 150,00 no cartão padrão</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#cartao 500 eletro 3x</code>
                <p className="text-sm text-gray-600 mt-1">Registra R$ 500,00 parcelado em 3x</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#cartao 150 ifood @nubank</code>
                <p className="text-sm text-gray-600 mt-1">Registra no cartão específico usando alias</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#gasto 50 uber</code>
                <p className="text-sm text-gray-600 mt-1">Registra gasto avulso</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#conta 500 conserto</code>
                <p className="text-sm text-gray-600 mt-1">Registra conta/despesa avulsa</p>
              </div>
            </div>
          </div>

          {/* Registrar Receitas */}
          <div className="mb-6">
            <h3 className="text-lg font-semibold mb-2 text-green-600">💰 Registrar Receitas</h3>
            <div className="bg-gray-50 p-4 rounded space-y-2">
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#receita 3000 salario</code>
                <p className="text-sm text-gray-600 mt-1">Registra renda fixa do mês</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#extra 500 freelance</code>
                <p className="text-sm text-gray-600 mt-1">Registra renda variável</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#recorrente 3000 salario 5</code>
                <p className="text-sm text-gray-600 mt-1">Cria renda recorrente (dia 5 de cada mês)</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#recorrente 3000 salario 5 31/12/2025</code>
                <p className="text-sm text-gray-600 mt-1">Renda recorrente com data de término</p>
              </div>
            </div>
          </div>

          {/* Consultas */}
          <div className="mb-6">
            <h3 className="text-lg font-semibold mb-2 text-purple-600">📊 Consultas</h3>
            <div className="bg-gray-50 p-4 rounded space-y-2">
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#saldo</code>
                <p className="text-sm text-gray-600 mt-1">Mostra saldo do mês atual</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#saldo 0</code>
                <p className="text-sm text-gray-600 mt-1">Mostra saldo do mês anterior</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#saldo 1</code>
                <p className="text-sm text-gray-600 mt-1">Mostra saldo do próximo mês</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#saldo 2</code>
                <p className="text-sm text-gray-600 mt-1">Mostra saldo daqui a 2 meses</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#fatura</code>
                <p className="text-sm text-gray-600 mt-1">Mostra faturas do mês atual e anterior</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#cartoes</code>
                <p className="text-sm text-gray-600 mt-1">Lista seus cartões e aliases</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#parcelas</code>
                <p className="text-sm text-gray-600 mt-1">Lista transações parceladas para adiantar</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#perfil</code>
                <p className="text-sm text-gray-600 mt-1">Mostra sua conta vinculada</p>
              </div>
            </div>
          </div>

          {/* Adiantar Parcelas */}
          <div className="mb-6">
            <h3 className="text-lg font-semibold mb-2 text-orange-600">⚡ Adiantar Parcelas</h3>
            <div className="bg-gray-50 p-4 rounded space-y-2">
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#parcelas</code>
                <p className="text-sm text-gray-600 mt-1">Lista suas compras parceladas com códigos numéricos</p>
              </div>
              <div>
                <code className="bg-gray-200 px-2 py-1 rounded text-sm">#adiantar 1 2 3</code>
                <p className="text-sm text-gray-600 mt-1">Adianta parcelas 2, 3 e 4 da transação 1</p>
              </div>
            </div>
          </div>

          {/* Ajuda */}
          <div>
            <h3 className="text-lg font-semibold mb-2 text-gray-600">ℹ️ Ajuda</h3>
            <div className="bg-gray-50 p-4 rounded">
              <code className="bg-gray-200 px-2 py-1 rounded text-sm">#ajuda</code>
              <p className="text-sm text-gray-600 mt-1">Mostra todos os comandos disponíveis</p>
            </div>
          </div>

          {/* Dicas */}
          <div className="mt-6 bg-blue-50 border border-blue-200 rounded p-4">
            <h3 className="font-semibold text-blue-800 mb-2">💡 Dicas</h3>
            <ul className="list-disc list-inside space-y-1 text-sm text-blue-700">
              <li>Todos os comandos começam com <strong>#</strong></li>
              <li>Use <strong>@alias</strong> para especificar o cartão (ex: @nubank, @pj)</li>
              <li>Valores podem usar ponto ou vírgula (150.50 ou 150,50)</li>
              <li>Parcelamento usa formato <strong>3x</strong>, <strong>10x</strong>, etc</li>
              <li>Comandos são processados instantaneamente</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
