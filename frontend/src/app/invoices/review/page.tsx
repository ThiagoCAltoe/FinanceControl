'use client'

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { api } from '@/lib/api'
import Menu from '@/components/Menu'

interface OfxTransaction {
  date: string
  amount: number
  description: string
  matchedTxId?: string | null
  matchDiff?: number
  installment?: { current: number; total: number } | null
}

function parseInstallmentFromDesc(desc: string): { current: number; total: number } | null {
  const match = desc.match(/(\d+)\s*\/\s*(\d+)/)
  if (!match) return null
  const current = parseInt(match[1])
  const total = parseInt(match[2])
  if (current < 1 || total < 2 || current > total) return null
  return { current, total }
}

function findCategoryByKeyword(categories: any[], description: string): string | undefined {
  const descLower = description.toLowerCase()
  for (const cat of categories) {
    if (cat.keywords && cat.keywords.length > 0) {
      for (const kw of cat.keywords) {
        if (descLower.includes(kw.toLowerCase())) {
          return cat.id
        }
      }
    }
  }
  return undefined
}

function parseOfx(text: string): OfxTransaction[] {
  const transactions: OfxTransaction[] = []
  // Match each STMTTRN block
  const blocks = text.split(/<STMTTRN>/i).slice(1)
  for (const block of blocks) {
    const end = block.search(/<\/STMTTRN>/i)
    const content = end >= 0 ? block.substring(0, end) : block

    const getValue = (tag: string): string => {
      // Handle both SGML (no closing tag) and XML (with closing tag)
      const regex = new RegExp(`<${tag}>\\s*([^<\\r\\n]+)`, 'i')
      const m = content.match(regex)
      return m ? m[1].trim() : ''
    }

    const dateRaw = getValue('DTPOSTED')
    const amountRaw = getValue('TRNAMT')
    const name = getValue('NAME')
    const memo = getValue('MEMO')

    if (!amountRaw) continue

    // Parse date: YYYYMMDD or YYYYMMDDHHMMSS
    let date = ''
    if (dateRaw.length >= 8) {
      const y = dateRaw.substring(0, 4)
      const m = dateRaw.substring(4, 6)
      const d = dateRaw.substring(6, 8)
      date = `${y}-${m}-${d}`
    }

    const amount = Math.abs(parseFloat(amountRaw.replace(',', '.')))
    const description = name || memo || ''

    if (!isNaN(amount)) {
      const installment = parseInstallmentFromDesc(description)
      transactions.push({ date, amount, description, installment })
    }
  }
  return transactions
}

export default function InvoiceReviewPage() {
  const router = useRouter()
  const [user, setUser] = useState<any>(null)
  const [cards, setCards] = useState<any[]>([])
  const [selectedCard, setSelectedCard] = useState('')
  const [invoices, setInvoices] = useState<any[]>([])
  const [selectedInvoice, setSelectedInvoice] = useState('')
  const [reviewData, setReviewData] = useState<any>(null)
  const [realTotal, setRealTotal] = useState('')
  const [searchAmount, setSearchAmount] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [sortBy, setSortBy] = useState<'date' | 'amount' | 'search'>('date')
  const [loading, setLoading] = useState(true)
  const [loadingReview, setLoadingReview] = useState(false)
  const [showAddModal, setShowAddModal] = useState(false)
  const [newTx, setNewTx] = useState({ description: '', amount: '', date: '', category_id: '' })
  const [categories, setCategories] = useState<any[]>([])
  const [ignoredIds, setIgnoredIds] = useState<Set<string>>(new Set())
  const [ofxTransactions, setOfxTransactions] = useState<OfxTransaction[]>([])
  const [showOfx, setShowOfx] = useState(false)
  const [showAllInvoices, setShowAllInvoices] = useState(false)
  const [linkingOfxIdx, setLinkingOfxIdx] = useState<number | null>(null)
  const [ignoredOfxIdxs, setIgnoredOfxIdxs] = useState<Set<number>>(new Set())
  const [savingAllNotes, setSavingAllNotes] = useState(false)
  const [savedNoteIds, setSavedNoteIds] = useState<Set<string>>(new Set())
  const [selectedOfxIdxs, setSelectedOfxIdxs] = useState<Set<number>>(new Set())
  const [launchingOfx, setLaunchingOfx] = useState(false)
  const ofxBaseRef = useRef<OfxTransaction[]>([]) // OFX originais sem match, para re-match

  useEffect(() => {
    const userData = localStorage.getItem('user')
    if (userData) setUser(JSON.parse(userData))
    const token = localStorage.getItem('token')
    if (!token) { router.push('/auth/login'); return }
    loadCards()
    loadCategories()
  }, [])

  const loadCards = async () => {
    try {
      const cardsData = await api.getCards()
      setCards(cardsData.filter((c: any) => c.is_active))
    } catch (error: any) {
      if (error.message?.includes('não autenticado')) router.push('/auth/login')
    } finally {
      setLoading(false)
    }
  }

  const loadInvoices = async (cardId: string) => {
    if (!cardId) { setInvoices([]); return }
    try {
      const data = await api.getInvoices(cardId)
      setInvoices(data)
    } catch (error: any) {
      console.error('Erro ao carregar faturas:', error)
    }
  }

  const loadReview = async (invoiceId: string, keepOfx = false) => {
    if (!invoiceId) { setReviewData(null); return }
    if (!keepOfx) setLoadingReview(true)
    try {
      const data = await api.getInvoiceReview(invoiceId)
      setReviewData(data)
      if (!keepOfx) {
        setRealTotal('')
        setSearchAmount('')
        setSortBy('date')
        setEditingId(null)
        setIgnoredIds(new Set())
        setOfxTransactions([])
        setShowOfx(false)
        setSavedNoteIds(new Set())
      }
    } catch (error: any) {
      console.error('Erro ao carregar revisão:', error)
      if (!keepOfx) alert(error.message || 'Erro ao carregar dados da fatura')
    } finally {
      if (!keepOfx) setLoadingReview(false)
    }
  }

  // Re-match OFX quando reviewData muda (apos criar/editar transacoes)
  useEffect(() => {
    if (ofxBaseRef.current.length > 0 && reviewData?.transactions) {
      matchOfxTransactions(ofxBaseRef.current)
    }
  }, [reviewData])

  const loadCategories = async () => {
    try {
      const data = await api.getCategories('expense')
      setCategories(data)
    } catch { /* ignore */ }
  }

  const handleCardChange = (cardId: string) => {
    setSelectedCard(cardId)
    setSelectedInvoice('')
    setReviewData(null)
    loadInvoices(cardId)
  }

  const handleInvoiceChange = (invoiceId: string) => {
    setSelectedInvoice(invoiceId)
    loadReview(invoiceId)
  }

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
  }

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr)
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  }

  const getMonthName = (m: number) => {
    const names = ['', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
    return names[m] || ''
  }

  const toggleIgnore = useCallback((id: string) => {
    setIgnoredIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleStartEdit = (tx: any) => {
    setEditingId(tx.id)
    setEditValue(tx.amount.toFixed(2))
    setEditDesc(tx.description)
  }

  const handleSaveEdit = async (txId: string) => {
    try {
      const updates: any = {}
      const tx = reviewData?.transactions.find((t: any) => t.id === txId)
      if (!tx) return

      const newAmount = parseFloat(editValue)
      if (!isNaN(newAmount) && Math.abs(newAmount - tx.amount) > 0.001) {
        updates.amount = newAmount
      }
      if (editDesc !== tx.description) {
        updates.description = editDesc
      }

      if (Object.keys(updates).length === 0) {
        setEditingId(null)
        return
      }

      await api.updateTransaction(txId, updates)
      setEditingId(null)
      loadReview(selectedInvoice)
    } catch (error: any) {
      alert(error.message || 'Erro ao salvar')
    }
  }

  const handleDeleteTransaction = async (txId: string, desc: string) => {
    if (!confirm(`Excluir "${desc}"?`)) return
    try {
      await api.deleteTransaction(txId)
      loadReview(selectedInvoice)
    } catch (error: any) {
      alert(error.message || 'Erro ao excluir')
    }
  }

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reviewData) return
    try {
      await api.createTransaction({
        description: newTx.description,
        amount: parseFloat(newTx.amount),
        type: 'card_expense',
        credit_card_id: reviewData.invoice.credit_card_id,
        transaction_date: newTx.date,
        category_id: newTx.category_id || undefined,
        installments: 1,
      })
      setShowAddModal(false)
      setNewTx({ description: '', amount: '', date: '', category_id: '' })
      loadReview(selectedInvoice)
    } catch (error: any) {
      alert(error.message || 'Erro ao criar transação')
    }
  }

  const handleRecalculate = async () => {
    if (!selectedInvoice) return
    try {
      await api.recalculateInvoice(selectedInvoice)
      loadReview(selectedInvoice)
    } catch (error: any) {
      alert(error.message || 'Erro ao recalcular')
    }
  }

  const handleOfxUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = ev.target?.result as string
      if (!text) return
      const parsed = parseOfx(text)
      if (parsed.length === 0) {
        alert('Nenhuma transacao encontrada no arquivo OFX')
        return
      }
      // Salvar base OFX e match com transacoes do sistema
      ofxBaseRef.current = parsed
      matchOfxTransactions(parsed)
      setShowOfx(true)
    }
    reader.readAsText(file, 'latin1')
    // Reset input so same file can be re-uploaded
    e.target.value = ''
  }

  const matchOfxTransactions = (ofxTxs: OfxTransaction[]) => {
    if (!reviewData?.transactions) { setOfxTransactions(ofxTxs); return }

    const systemTxs: any[] = reviewData.transactions.filter((t: any) => t.type === 'card_expense')
    const usedSystemIds = new Set<string>()
    const result: OfxTransaction[] = new Array(ofxTxs.length)

    // Pass 1: exact amount matches (diff < R$0.02) - best date wins
    for (let i = 0; i < ofxTxs.length; i++) {
      const ofx = ofxTxs[i]
      let bestMatch: any = null
      let bestDateDiff = Infinity

      for (const sys of systemTxs) {
        if (usedSystemIds.has(sys.id)) continue
        const amountDiff = Math.abs(sys.amount - ofx.amount)
        if (amountDiff >= 0.02) continue
        let dateDiff = 0
        if (ofx.date && sys.transaction_date) {
          dateDiff = Math.abs(new Date(ofx.date).getTime() - new Date(sys.transaction_date).getTime()) / (1000 * 60 * 60 * 24)
        }
        if (dateDiff < bestDateDiff) {
          bestDateDiff = dateDiff
          bestMatch = sys
        }
      }

      if (bestMatch) {
        usedSystemIds.add(bestMatch.id)
        result[i] = {
          ...ofx,
          matchedTxId: bestMatch.id,
          matchDiff: Math.round((bestMatch.amount - ofx.amount) * 100) / 100,
        }
      }
    }

    // Pass 2: fuzzy amount matches (diff < R$1) - score by amount*100 + date
    for (let i = 0; i < ofxTxs.length; i++) {
      if (result[i]) continue
      const ofx = ofxTxs[i]
      let bestMatch: any = null
      let bestScore = Infinity

      for (const sys of systemTxs) {
        if (usedSystemIds.has(sys.id)) continue
        const amountDiff = Math.abs(sys.amount - ofx.amount)
        if (amountDiff >= 1.0) continue
        let dateDiff = 999
        if (ofx.date && sys.transaction_date) {
          dateDiff = Math.abs(new Date(ofx.date).getTime() - new Date(sys.transaction_date).getTime()) / (1000 * 60 * 60 * 24)
        }
        const score = amountDiff * 100 + dateDiff
        if (score < bestScore) {
          bestScore = score
          bestMatch = sys
        }
      }

      if (bestMatch) {
        usedSystemIds.add(bestMatch.id)
        result[i] = {
          ...ofx,
          matchedTxId: bestMatch.id,
          matchDiff: Math.round((bestMatch.amount - ofx.amount) * 100) / 100,
        }
      } else {
        result[i] = { ...ofx, matchedTxId: null, matchDiff: undefined }
      }
    }

    setOfxTransactions(result)
    setIgnoredOfxIdxs(new Set())
  }

  const toggleOfxIgnore = useCallback((idx: number) => {
    setIgnoredOfxIdxs(prev => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }, [])

  // Garante que a data caia dentro do periodo da fatura e usa meio-dia pra evitar problema de timezone
  const getTransactionDate = (dateStr: string | undefined): string => {
    if (!reviewData?.period) return dateStr ? `${dateStr}T12:00:00` : new Date().toISOString()
    const periodStart = reviewData.period.start.split('T')[0]
    const periodEnd = reviewData.period.end.split('T')[0]
    let date = dateStr || periodEnd
    if (date < periodStart) date = periodStart
    if (date > periodEnd) date = periodEnd
    // Meio-dia para garantir que caia dentro do período (boundaries usam meio-dia)
    return `${date}T12:00:00`
  }

  // Verifica se OFX é parcela 2+/N sem match (deve ser ignorado)
  const isIgnoredInstallment = (ofx: OfxTransaction): boolean => {
    if (!ofx.installment) return false
    return ofx.installment.current > 1 && !ofx.matchedTxId
  }

  const handleLaunchOfxToSystem = async (ofx: OfxTransaction) => {
    if (!reviewData) return
    try {
      const categoryId = findCategoryByKeyword(categories, ofx.description)
      const isFirstInstallment = ofx.installment && ofx.installment.current === 1

      await api.createTransaction({
        description: ofx.description,
        amount: isFirstInstallment ? ofx.amount * ofx.installment!.total : ofx.amount,
        type: 'card_expense',
        credit_card_id: reviewData.invoice.credit_card_id,
        transaction_date: getTransactionDate(ofx.date),
        installments: isFirstInstallment ? ofx.installment!.total : 1,
        notes: `OFX: ${ofx.description}`,
        category_id: categoryId,
      })
      // Recarrega review mantendo OFX - o useEffect re-match automaticamente
      await loadReview(selectedInvoice, true)
    } catch (error: any) {
      alert(error.message || 'Erro ao criar transacao')
    }
  }

  const handleBatchLaunchOfx = async () => {
    if (!reviewData) return
    const idxsToLaunch = Array.from(selectedOfxIdxs).filter(idx => {
      const ofx = ofxTransactions[idx]
      return ofx && !ofx.matchedTxId && !ignoredOfxIdxs.has(idx) && !isIgnoredInstallment(ofx)
    })

    if (idxsToLaunch.length === 0) {
      alert('Nenhuma transacao selecionada para lancar')
      return
    }

    if (!confirm(`Lancar ${idxsToLaunch.length} transacao(oes) no sistema?`)) return

    setLaunchingOfx(true)
    try {
      for (const idx of idxsToLaunch) {
        const ofx = ofxTransactions[idx]
        const categoryId = findCategoryByKeyword(categories, ofx.description)
        const isFirstInstallment = ofx.installment && ofx.installment.current === 1

        await api.createTransaction({
          description: ofx.description,
          amount: isFirstInstallment ? ofx.amount * ofx.installment!.total : ofx.amount,
          type: 'card_expense',
          credit_card_id: reviewData.invoice.credit_card_id,
          transaction_date: getTransactionDate(ofx.date),
          installments: isFirstInstallment ? ofx.installment!.total : 1,
          notes: `OFX: ${ofx.description}`,
          category_id: categoryId,
        })
      }
      setSelectedOfxIdxs(new Set())
      await loadReview(selectedInvoice, true)
    } catch (error: any) {
      alert(error.message || 'Erro ao criar transacoes')
      await loadReview(selectedInvoice, true)
    } finally {
      setLaunchingOfx(false)
    }
  }

  const toggleOfxSelect = useCallback((idx: number) => {
    setSelectedOfxIdxs(prev => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }, [])

  const selectAllUnmatchedOfx = useCallback(() => {
    const unmatched = new Set<number>()
    ofxTransactions.forEach((ofx, idx) => {
      if (!ofx.matchedTxId && !ignoredOfxIdxs.has(idx) && !isIgnoredInstallment(ofx)) {
        unmatched.add(idx)
      }
    })
    setSelectedOfxIdxs(unmatched)
  }, [ofxTransactions, ignoredOfxIdxs])

  const handleSaveOfxAsNotes = async (txId: string, ofxDesc: string) => {
    try {
      const tx = reviewData?.transactions.find((t: any) => t.id === txId)
      const updates: any = { notes: `OFX: ${ofxDesc}` }
      let matchedCatId: string | undefined
      if (tx && !tx.category_id) {
        matchedCatId = findCategoryByKeyword(categories, ofxDesc)
        if (matchedCatId) updates.category_id = matchedCatId
      }
      await api.updateTransaction(txId, updates)
      const matchedCat = matchedCatId ? categories.find((c: any) => c.id === matchedCatId) : null
      setReviewData((prev: any) => ({
        ...prev,
        transactions: prev.transactions.map((t: any) =>
          t.id === txId ? { ...t, notes: `OFX: ${ofxDesc}`, ...(matchedCat ? { category_id: matchedCat.id, category_name: matchedCat.name, category_color: matchedCat.color } : {}) } : t
        ),
      }))
      setSavedNoteIds(prev => new Set(prev).add(txId))
    } catch (error: any) {
      alert(error.message || 'Erro ao salvar notas')
    }
  }

  const handleSaveAllOfxNotes = async () => {
    const matched = ofxTransactions.filter((t, i) => t.matchedTxId && !ignoredOfxIdxs.has(i))
    if (matched.length === 0) return
    setSavingAllNotes(true)
    try {
      await Promise.all(
        matched.map(ofx => {
          const tx = reviewData?.transactions.find((t: any) => t.id === ofx.matchedTxId)
          const updates: any = { notes: `OFX: ${ofx.description}` }
          if (tx && !tx.category_id) {
            const catId = findCategoryByKeyword(categories, ofx.description)
            if (catId) updates.category_id = catId
          }
          return api.updateTransaction(ofx.matchedTxId!, updates)
        })
      )
      // Reload para pegar as categorias atualizadas do backend
      await loadReview(selectedInvoice, true)
      setSavedNoteIds(prev => {
        const next = new Set(prev)
        matched.forEach(ofx => next.add(ofx.matchedTxId!))
        return next
      })
    } catch (error: any) {
      alert(error.message || 'Erro ao salvar notas')
    } finally {
      setSavingAllNotes(false)
    }
  }

  const handleUnmatchOfx = (idx: number) => {
    setOfxTransactions(prev => prev.map((t, i) =>
      i === idx ? { ...t, matchedTxId: null, matchDiff: undefined } : t
    ))
  }

  const handleStartLinking = (idx: number) => {
    setLinkingOfxIdx(idx)
  }

  const handleLinkToSystem = (systemTxId: string) => {
    if (linkingOfxIdx === null) return
    const sysTx = reviewData?.transactions.find((t: any) => t.id === systemTxId)
    if (!sysTx) return
    const ofx = ofxTransactions[linkingOfxIdx]
    const diff = Math.round((sysTx.amount - ofx.amount) * 100) / 100

    setOfxTransactions(prev => prev.map((t, i) => {
      // Remove old match if another OFX was pointing to this system tx
      if (t.matchedTxId === systemTxId && i !== linkingOfxIdx) {
        return { ...t, matchedTxId: null, matchDiff: undefined }
      }
      if (i === linkingOfxIdx) {
        return { ...t, matchedTxId: systemTxId, matchDiff: diff }
      }
      return t
    }))
    setLinkingOfxIdx(null)
  }

  // Set of system IDs already matched by OFX (for highlighting available ones)
  const matchedSystemIds = useMemo(() => {
    return new Set(ofxTransactions.filter(t => t.matchedTxId).map(t => t.matchedTxId))
  }, [ofxTransactions])

  // Filter and sort invoices
  const filteredInvoices = useMemo(() => {
    if (invoices.length === 0) return []
    // Sort by year desc, month desc
    const sorted = [...invoices].sort((a, b) => {
      if (a.reference_year !== b.reference_year) return b.reference_year - a.reference_year
      return b.reference_month - a.reference_month
    })

    if (showAllInvoices) return sorted

    // Find the most recent paid invoice
    const latestPaidIdx = sorted.findIndex(inv => inv.status === 'paid')

    return sorted.filter((inv, idx) => {
      // Hide zero-amount invoices
      const amount = inv.current_amount || inv.total_amount || 0
      if (amount === 0) return false
      // Hide paid except the most recent one
      if (inv.status === 'paid' && idx !== latestPaidIdx) return false
      return true
    })
  }, [invoices, showAllInvoices])

  // Recalculate summary excluding ignored
  const adjustedSummary = useMemo(() => {
    if (!reviewData?.transactions) return null
    let totalExpenses = 0
    let totalDiscounts = 0
    let count = 0
    for (const tx of reviewData.transactions) {
      if (ignoredIds.has(tx.id)) continue
      count++
      if (tx.type === 'card_expense') {
        totalExpenses += tx.amount
      } else {
        totalDiscounts += tx.amount
      }
    }
    const net = Math.round((totalExpenses - totalDiscounts) * 100) / 100
    const paidAmount = reviewData.invoice.paid_amount || 0
    return {
      count,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      totalDiscounts: Math.round(totalDiscounts * 100) / 100,
      net,
      remaining: Math.round((net - paidAmount) * 100) / 100,
      ignoredCount: ignoredIds.size,
    }
  }, [reviewData, ignoredIds])

  // Sorted transactions
  const sortedTransactions = useMemo(() => {
    if (!reviewData?.transactions) return []
    const txs = [...reviewData.transactions]

    if (sortBy === 'amount') {
      return txs.sort((a: any, b: any) => b.amount - a.amount)
    }
    if (sortBy === 'search' && searchAmount) {
      const target = parseFloat(searchAmount.replace(',', '.'))
      if (!isNaN(target)) {
        return txs.sort((a: any, b: any) =>
          Math.abs(a.amount - target) - Math.abs(b.amount - target)
        )
      }
    }
    return txs.sort((a: any, b: any) =>
      new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime()
    )
  }, [reviewData?.transactions, sortBy, searchAmount])

  const searchTarget = searchAmount ? parseFloat(searchAmount.replace(',', '.')) : null

  const difference = useMemo(() => {
    if (!adjustedSummary || !realTotal) return null
    const real = parseFloat(realTotal.replace(',', '.'))
    if (isNaN(real)) return null
    return Math.round((real - adjustedSummary.remaining) * 100) / 100
  }, [realTotal, adjustedSummary])

  // OFX stats (excluding ignored OFX)
  const ofxStats = useMemo(() => {
    if (ofxTransactions.length === 0) return null
    const active = ofxTransactions.filter((_, i) => !ignoredOfxIdxs.has(i))
    const matched = active.filter(t => t.matchedTxId)
    const unmatched = active.filter(t => !t.matchedTxId && !isIgnoredInstallment(t))
    const ignoredInstallments = active.filter(t => isIgnoredInstallment(t))
    const ofxTotal = Math.round(active.reduce((s, t) => s + t.amount, 0) * 100) / 100
    const matchedSysIds = new Set(matched.map(t => t.matchedTxId))
    const unmatchedSystem = (reviewData?.transactions || []).filter(
      (t: any) => t.type === 'card_expense' && !matchedSysIds.has(t.id) && !ignoredIds.has(t.id)
    )
    return { matched: matched.length, unmatched: unmatched.length, ignoredInstallments: ignoredInstallments.length, ofxTotal, unmatchedSystem, ignoredCount: ignoredOfxIdxs.size }
  }, [ofxTransactions, reviewData, ignoredIds, ignoredOfxIdxs])

  // Count selected unmatched OFX items ready to launch (exclude ignored installments)
  const selectedUnmatchedCount = useMemo(() => {
    return Array.from(selectedOfxIdxs).filter(idx => {
      const ofx = ofxTransactions[idx]
      return ofx && !ofx.matchedTxId && !ignoredOfxIdxs.has(idx) && !isIgnoredInstallment(ofx)
    }).length
  }, [selectedOfxIdxs, ofxTransactions, ignoredOfxIdxs])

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

      <main className="max-w-6xl mx-auto px-4 py-8">
        <div className="mb-6">
          <Link href="/dashboard" className="text-blue-600 hover:underline">
            &larr; Voltar ao Dashboard
          </Link>
        </div>

        <h1 className="text-3xl font-bold mb-6">Revisar Fatura</h1>

        {/* Seletores */}
        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-2">Cartao</label>
              <select
                value={selectedCard}
                onChange={(e) => handleCardChange(e.target.value)}
                className="w-full px-4 py-2 border rounded-lg"
              >
                <option value="">Selecione um cartao...</option>
                {cards.map((card: any) => (
                  <option key={card.id} value={card.id}>{card.name}</option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-medium">Fatura</label>
                {selectedCard && invoices.length > filteredInvoices.length && (
                  <button
                    onClick={() => setShowAllInvoices(!showAllInvoices)}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    {showAllInvoices ? 'Esconder pagas/zeradas' : `Mostrar todas (${invoices.length})`}
                  </button>
                )}
              </div>
              <select
                value={selectedInvoice}
                onChange={(e) => handleInvoiceChange(e.target.value)}
                className="w-full px-4 py-2 border rounded-lg"
                disabled={!selectedCard}
              >
                <option value="">Selecione uma fatura...</option>
                {filteredInvoices.map((inv: any) => (
                  <option key={inv.id} value={inv.id}>
                    {getMonthName(inv.reference_month)}/{inv.reference_year} - {inv.status === 'open' ? 'Aberta' : inv.status === 'closed' ? 'Fechada' : 'Paga'}
                    {inv.current_amount ? ` - ${formatCurrency(inv.current_amount)}` : inv.total_amount ? ` - ${formatCurrency(inv.total_amount)}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {loadingReview && (
          <div className="text-center py-8 text-gray-500">Carregando dados da fatura...</div>
        )}

        {reviewData && !loadingReview && adjustedSummary && (
          <>
            {/* Header da fatura */}
            <div className="bg-white rounded-lg shadow p-6 mb-6">
              <div className="flex flex-wrap justify-between items-start gap-4">
                <div>
                  <h2 className="text-xl font-bold">{reviewData.card.name} - {getMonthName(reviewData.invoice.reference_month)}/{reviewData.invoice.reference_year}</h2>
                  <p className="text-sm text-gray-500">
                    Periodo: {formatDate(reviewData.period.start)} a {formatDate(reviewData.period.end)}
                    {' '} | Status: <span className={`font-medium ${reviewData.invoice.status === 'open' ? 'text-yellow-600' : reviewData.invoice.status === 'closed' ? 'text-blue-600' : 'text-green-600'}`}>
                      {reviewData.invoice.status === 'open' ? 'Aberta' : reviewData.invoice.status === 'closed' ? 'Fechada' : 'Paga'}
                    </span>
                  </p>
                  <p className="text-sm text-gray-500 mt-1">
                    {adjustedSummary.count} transacoes{adjustedSummary.ignoredCount > 0 && ` (${adjustedSummary.ignoredCount} desconsideradas)`}
                    {' '}| Despesas: {formatCurrency(adjustedSummary.totalExpenses)}
                    {adjustedSummary.totalDiscounts > 0 && ` | Descontos: ${formatCurrency(adjustedSummary.totalDiscounts)}`}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-bold">{formatCurrency(adjustedSummary.net)}</div>
                  <div className="text-xs text-gray-500">
                    Total{adjustedSummary.ignoredCount > 0 ? ' (ajustado)' : ' sistema'}
                  </div>
                  {reviewData.invoice.paid_amount > 0 && (
                    <>
                      <div className="text-sm text-green-600 mt-1">Pago: {formatCurrency(reviewData.invoice.paid_amount)}</div>
                      <div className="text-lg font-bold mt-0.5">{formatCurrency(adjustedSummary.remaining)}</div>
                      <div className="text-xs text-gray-500">Restante</div>
                    </>
                  )}
                </div>
              </div>

              {/* Comparacao com valor real + acoes */}
              <div className="mt-4 pt-4 border-t flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <label className="text-sm font-medium whitespace-nowrap">Valor cobrado (banco):</label>
                  <input
                    type="text"
                    value={realTotal}
                    onChange={(e) => setRealTotal(e.target.value)}
                    placeholder="0,00"
                    className="w-36 px-3 py-1.5 border rounded-lg text-right"
                  />
                </div>
                {difference !== null && (
                  <div className={`text-lg font-bold ${Math.abs(difference) < 0.01 ? 'text-green-600' : 'text-red-600'}`}>
                    Diferenca: {difference >= 0 ? '+' : ''}{formatCurrency(difference)}
                  </div>
                )}
                <div className="flex gap-2 ml-auto flex-wrap">
                  <label className="px-3 py-1.5 bg-orange-600 text-white rounded-lg hover:bg-orange-700 text-sm cursor-pointer">
                    Importar OFX
                    <input type="file" accept=".ofx,.OFX" onChange={handleOfxUpload} className="hidden" />
                  </label>
                  <button
                    onClick={() => { loadCategories(); setShowAddModal(true) }}
                    className="px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm"
                  >
                    + Transacao
                  </button>
                  <button
                    onClick={handleRecalculate}
                    className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
                  >
                    Recalcular
                  </button>
                </div>
              </div>
            </div>

            {/* OFX Comparison */}
            {ofxTransactions.length > 0 && (
              <div className="bg-white rounded-lg shadow mb-6">
                <div
                  className="p-4 flex justify-between items-center cursor-pointer hover:bg-gray-50"
                  onClick={() => setShowOfx(!showOfx)}
                >
                  <div className="flex items-center gap-3">
                    <h3 className="font-bold text-lg">OFX - Extrato do Banco</h3>
                    {ofxStats && (
                      <span className="text-sm text-gray-500">
                        {ofxTransactions.length} lancamentos{ofxStats.ignoredCount > 0 && ` (${ofxStats.ignoredCount} ignorados)`} | Total: {formatCurrency(ofxStats.ofxTotal)}
                        {' '}| <span className="text-green-600">{ofxStats.matched} combinados</span>
                        {ofxStats.unmatched > 0 && <span className="text-red-600"> | {ofxStats.unmatched} sem match</span>}
                        {ofxStats.ignoredInstallments > 0 && <span className="text-gray-400"> | {ofxStats.ignoredInstallments} parcelas ignoradas</span>}
                        {ofxStats.unmatchedSystem.length > 0 && <span className="text-yellow-600"> | {ofxStats.unmatchedSystem.length} so no sistema</span>}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {ofxStats && ofxStats.unmatched > 0 && (
                      <button
                        onClick={(e) => { e.stopPropagation(); selectAllUnmatchedOfx() }}
                        className="px-3 py-1 bg-gray-200 text-gray-700 rounded text-xs hover:bg-gray-300"
                      >
                        Selecionar sem match ({ofxStats.unmatched})
                      </button>
                    )}
                    {selectedUnmatchedCount > 0 && (
                      <button
                        onClick={(e) => { e.stopPropagation(); handleBatchLaunchOfx() }}
                        disabled={launchingOfx}
                        className="px-3 py-1 bg-green-600 text-white rounded text-xs hover:bg-green-700 disabled:opacity-50"
                      >
                        {launchingOfx ? 'Lancando...' : `Lancar selecionados (${selectedUnmatchedCount})`}
                      </button>
                    )}
                    {ofxStats && ofxStats.matched > 0 && (
                      <button
                        onClick={(e) => { e.stopPropagation(); handleSaveAllOfxNotes() }}
                        disabled={savingAllNotes}
                        className="px-3 py-1 bg-purple-600 text-white rounded text-xs hover:bg-purple-700 disabled:opacity-50"
                      >
                        {savingAllNotes ? 'Salvando...' : `Salvar todas notas (${ofxStats.matched})`}
                      </button>
                    )}
                    <span className="text-gray-400">{showOfx ? '▲' : '▼'}</span>
                  </div>
                </div>

                {showOfx && (
                  <div className="border-t overflow-x-auto">
                    {linkingOfxIdx !== null && (
                      <div className="px-4 py-2 bg-blue-100 border-b text-sm text-blue-800">
                        Vinculando OFX #{linkingOfxIdx + 1} ({formatCurrency(ofxTransactions[linkingOfxIdx]?.amount)}) — clique numa transacao na tabela abaixo para vincular
                        <button onClick={() => setLinkingOfxIdx(null)} className="ml-3 text-blue-600 underline">cancelar</button>
                      </div>
                    )}
                    <table className="w-full text-sm">
                      <thead className="bg-orange-50 border-b">
                        <tr>
                          <th className="w-8 px-2 py-2"></th>
                          <th className="text-left px-3 py-2 font-medium">Data</th>
                          <th className="text-left px-3 py-2 font-medium">Descricao OFX</th>
                          <th className="text-right px-3 py-2 font-medium">Valor OFX</th>
                          <th className="text-center px-3 py-2 font-medium w-24">Match</th>
                          <th className="text-left px-3 py-2 font-medium">Descricao Sistema</th>
                          <th className="text-right px-3 py-2 font-medium">Valor Sis.</th>
                          <th className="text-right px-3 py-2 font-medium">Diff</th>
                          <th className="text-center px-3 py-2 font-medium">Acoes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ofxTransactions.map((ofx, idx) => {
                          const matchedTx = ofx.matchedTxId
                            ? reviewData.transactions.find((t: any) => t.id === ofx.matchedTxId)
                            : null
                          const isLinking = linkingOfxIdx === idx
                          const isOfxIgnored = ignoredOfxIdxs.has(idx)
                          const isSkippedInstallment = isIgnoredInstallment(ofx)
                          return (
                            <tr key={idx} className={`border-b ${isOfxIgnored ? 'opacity-30' : isSkippedInstallment ? 'opacity-40 bg-gray-50' : isLinking ? 'bg-blue-50 ring-2 ring-blue-400' : !ofx.matchedTxId ? 'bg-red-50' : ofx.matchDiff !== 0 ? 'bg-yellow-50' : ''}`}>
                              <td className="px-2 py-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={isOfxIgnored}
                                  onChange={() => toggleOfxIgnore(idx)}
                                  title={isOfxIgnored ? 'Reconsiderar' : 'Ignorar'}
                                  className="cursor-pointer accent-gray-400"
                                />
                              </td>
                              <td className={`px-3 py-2 whitespace-nowrap ${isOfxIgnored ? 'line-through' : ''}`}>{ofx.date ? formatDate(ofx.date) : '-'}</td>
                              <td className={`px-3 py-2 text-xs max-w-[180px] truncate ${isOfxIgnored ? 'line-through' : ''}`} title={ofx.description}>
                                {ofx.description}
                                {ofx.installment && (
                                  <span className={`ml-1 inline-block px-1.5 py-0.5 rounded text-xs font-medium ${
                                    ofx.installment.current === 1
                                      ? 'bg-blue-100 text-blue-700'
                                      : isSkippedInstallment
                                        ? 'bg-gray-200 text-gray-500'
                                        : 'bg-gray-100 text-gray-600'
                                  }`}>
                                    {ofx.installment.current === 1
                                      ? `1/${ofx.installment.total} (lancar ${ofx.installment.total}x)`
                                      : isSkippedInstallment
                                        ? `${ofx.installment.current}/${ofx.installment.total} ignora`
                                        : `${ofx.installment.current}/${ofx.installment.total}`
                                    }
                                  </span>
                                )}
                              </td>
                              <td className={`px-3 py-2 text-right font-mono ${isOfxIgnored ? 'line-through' : ''}`}>{formatCurrency(ofx.amount)}</td>
                              <td className="px-3 py-2 text-center">
                                {ofx.matchedTxId ? (
                                  <div className="flex items-center justify-center gap-1">
                                    <span className="text-green-500">✓</span>
                                    <button onClick={() => handleUnmatchOfx(idx)} className="text-red-400 hover:text-red-600 text-xs" title="Desvincular">✕</button>
                                    <button onClick={() => handleStartLinking(idx)} className="text-blue-400 hover:text-blue-600 text-xs" title="Trocar match">↺</button>
                                  </div>
                                ) : isSkippedInstallment ? (
                                  <span className="text-gray-400 text-xs">-</span>
                                ) : (
                                  <button
                                    onClick={() => handleStartLinking(idx)}
                                    className={`text-xs px-2 py-0.5 rounded ${isLinking ? 'bg-blue-600 text-white' : 'bg-gray-200 hover:bg-blue-200 text-gray-700'}`}
                                  >
                                    vincular
                                  </button>
                                )}
                              </td>
                              <td className="px-3 py-2 text-xs max-w-[180px] truncate" title={matchedTx?.description || ''}>
                                {matchedTx ? matchedTx.description : isSkippedInstallment ? <span className="text-gray-400 italic">parcela ignorada</span> : <span className="text-red-500 italic">sem match</span>}
                              </td>
                              <td className="px-3 py-2 text-right font-mono">
                                {matchedTx ? formatCurrency(matchedTx.amount) : '-'}
                              </td>
                              <td className={`px-3 py-2 text-right font-mono text-xs ${ofx.matchDiff !== undefined && ofx.matchDiff !== 0 ? 'text-red-600 font-bold' : 'text-green-600'}`}>
                                {ofx.matchDiff !== undefined ? `${ofx.matchDiff >= 0 ? '+' : ''}${ofx.matchDiff.toFixed(2)}` : ''}
                              </td>
                              <td className="px-3 py-2 text-center whitespace-nowrap">
                                {ofx.matchedTxId && matchedTx ? (
                                  (savedNoteIds.has(ofx.matchedTxId) || matchedTx.notes?.startsWith('OFX:')) && matchedTx.category_id ? (
                                    <span className="text-xs text-green-500" title="Nota salva">✓</span>
                                  ) : (
                                    <button
                                      onClick={() => handleSaveOfxAsNotes(ofx.matchedTxId!, ofx.description)}
                                      className="text-xs text-purple-600 hover:text-purple-800"
                                      title={!matchedTx.category_id ? 'Categorizar via keyword' : 'Salvar nome OFX como nota na transacao'}
                                    >
                                      {!matchedTx.category_id && (matchedTx.notes?.startsWith('OFX:') || savedNoteIds.has(ofx.matchedTxId)) ? 'categorizar' : 'nota'}
                                    </button>
                                  )
                                ) : isSkippedInstallment ? (
                                  null
                                ) : !isOfxIgnored ? (
                                  <div className="flex items-center gap-1.5 justify-center">
                                    <input
                                      type="checkbox"
                                      checked={selectedOfxIdxs.has(idx)}
                                      onChange={() => toggleOfxSelect(idx)}
                                      title="Selecionar para lancar em lote"
                                      className="cursor-pointer accent-green-600"
                                    />
                                    <button
                                      onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleLaunchOfxToSystem(ofx) }}
                                      className="text-xs text-green-600 hover:text-green-800 font-medium"
                                      title={ofx.installment && ofx.installment.current === 1 ? `Lancar como ${ofx.installment.total}x parcelado` : 'Criar transacao no sistema com estes dados'}
                                    >
                                      {ofx.installment && ofx.installment.current === 1 ? `lancar ${ofx.installment.total}x` : 'lancar'}
                                    </button>
                                  </div>
                                ) : null}
                              </td>
                            </tr>
                          )
                        })}
                        {/* Show system-only transactions that didn't match */}
                        {ofxStats && ofxStats.unmatchedSystem.length > 0 && (
                          <>
                            <tr className="bg-yellow-100">
                              <td colSpan={9} className="px-4 py-2 font-medium text-yellow-800 text-xs">
                                Transacoes no sistema sem correspondente no OFX:
                              </td>
                            </tr>
                            {ofxStats.unmatchedSystem.map((sys: any) => (
                              <tr key={sys.id} className="border-b bg-yellow-50">
                                <td className="px-2 py-2"></td>
                                <td className="px-3 py-2 whitespace-nowrap">{formatDate(sys.transaction_date)}</td>
                                <td className="px-3 py-2 text-xs" colSpan={2}>-</td>
                                <td className="px-3 py-2 text-center"><span className="text-yellow-500 font-bold">!</span></td>
                                <td className="px-3 py-2 text-xs">{sys.description}</td>
                                <td className="px-3 py-2 text-right font-mono">{formatCurrency(sys.amount)}</td>
                                <td className="px-3 py-2" colSpan={2}></td>
                              </tr>
                            ))}
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Busca por valor e ordenacao */}
            <div className="bg-white rounded-lg shadow p-4 mb-6">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  <label className="text-sm font-medium whitespace-nowrap">Buscar valor:</label>
                  <input
                    type="text"
                    value={searchAmount}
                    onChange={(e) => {
                      setSearchAmount(e.target.value)
                      if (e.target.value) setSortBy('search')
                      else setSortBy('date')
                    }}
                    placeholder="35,04"
                    className="w-32 px-3 py-1.5 border rounded-lg text-right"
                  />
                  {searchAmount && (
                    <button
                      onClick={() => { setSearchAmount(''); setSortBy('date') }}
                      className="text-gray-400 hover:text-gray-600 text-sm"
                    >
                      limpar
                    </button>
                  )}
                </div>
                <div className="flex gap-1">
                  <button
                    onClick={() => setSortBy('date')}
                    className={`px-3 py-1 rounded text-sm ${sortBy === 'date' ? 'bg-blue-600 text-white' : 'bg-gray-100 hover:bg-gray-200'}`}
                  >
                    Data
                  </button>
                  <button
                    onClick={() => setSortBy('amount')}
                    className={`px-3 py-1 rounded text-sm ${sortBy === 'amount' ? 'bg-blue-600 text-white' : 'bg-gray-100 hover:bg-gray-200'}`}
                  >
                    Valor
                  </button>
                  {searchAmount && (
                    <button
                      onClick={() => setSortBy('search')}
                      className={`px-3 py-1 rounded text-sm ${sortBy === 'search' ? 'bg-blue-600 text-white' : 'bg-gray-100 hover:bg-gray-200'}`}
                    >
                      Proximidade
                    </button>
                  )}
                </div>
                {ignoredIds.size > 0 && (
                  <button
                    onClick={() => setIgnoredIds(new Set())}
                    className="text-xs text-gray-500 hover:text-gray-700 underline"
                  >
                    Limpar desconsideradas ({ignoredIds.size})
                  </button>
                )}
              </div>
            </div>

            {/* Lista de transacoes */}
            <div className="bg-white rounded-lg shadow overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="w-8 px-2 py-3"></th>
                      <th className="text-left px-4 py-3 font-medium">Data</th>
                      <th className="text-left px-4 py-3 font-medium">Descricao</th>
                      <th className="text-left px-4 py-3 font-medium">Categoria</th>
                      <th className="text-left px-4 py-3 font-medium">Parcela</th>
                      <th className="text-right px-4 py-3 font-medium">Valor</th>
                      {searchTarget !== null && <th className="text-right px-4 py-3 font-medium">Diff</th>}
                      <th className="text-center px-4 py-3 font-medium w-20">Acoes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedTransactions.map((tx: any, idx: number) => {
                      const diff = searchTarget !== null ? tx.amount - searchTarget : null
                      const isClosest = sortBy === 'search' && idx === 0 && searchTarget !== null
                      const isEditing = editingId === tx.id
                      const isIgnored = ignoredIds.has(tx.id)
                      const isAlreadyMatched = matchedSystemIds.has(tx.id)
                      const isLinkTarget = linkingOfxIdx !== null && tx.type === 'card_expense'

                      return (
                        <tr
                          key={tx.id}
                          onClick={() => { if (isLinkTarget && !isEditing) handleLinkToSystem(tx.id) }}
                          className={`border-b hover:bg-gray-50 ${isClosest ? 'bg-yellow-50 border-l-4 border-l-yellow-400' : ''} ${tx.type !== 'card_expense' ? 'bg-green-50' : ''} ${isIgnored ? 'opacity-40' : ''} ${isLinkTarget ? 'cursor-pointer hover:!bg-blue-100' : ''} ${isLinkTarget && isAlreadyMatched ? 'opacity-50' : ''}`}
                        >
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={isIgnored}
                              onChange={() => toggleIgnore(tx.id)}
                              title={isIgnored ? 'Reconsiderar' : 'Desconsiderar'}
                              className="cursor-pointer accent-gray-400"
                            />
                          </td>
                          <td className={`px-4 py-2 whitespace-nowrap ${isIgnored ? 'line-through' : ''}`}>{formatDate(tx.transaction_date)}</td>
                          <td className={`px-4 py-2 ${isIgnored ? 'line-through' : ''}`}>
                            {isEditing ? (
                              <input
                                type="text"
                                value={editDesc}
                                onChange={(e) => setEditDesc(e.target.value)}
                                className="w-full px-2 py-1 border rounded text-sm"
                                onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(tx.id)}
                              />
                            ) : (
                              <>
                                <span
                                  className="cursor-pointer hover:text-blue-600"
                                  onClick={() => handleStartEdit(tx)}
                                  title="Clique para editar"
                                >
                                  {tx.description}
                                </span>
                                {tx.notes && (
                                  <span className="block text-xs text-gray-400 truncate max-w-[250px]" title={tx.notes}>{tx.notes}</span>
                                )}
                              </>
                            )}
                          </td>
                          <td className="px-4 py-2">
                            {tx.category_name && (
                              <span
                                className="px-2 py-0.5 rounded text-xs"
                                style={{ backgroundColor: tx.category_color + '30', color: tx.category_color }}
                              >
                                {tx.category_name}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2 text-gray-500">
                            {tx.installments && tx.installments > 1 && `${tx.current_installment}/${tx.installments}`}
                          </td>
                          <td className={`px-4 py-2 text-right font-mono whitespace-nowrap ${isIgnored ? 'line-through' : ''}`}>
                            {isEditing ? (
                              <input
                                type="text"
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                className="w-24 px-2 py-1 border rounded text-sm text-right"
                                onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(tx.id)}
                                autoFocus
                              />
                            ) : (
                              <span
                                className={`cursor-pointer hover:text-blue-600 ${tx.type !== 'card_expense' ? 'text-green-600' : ''}`}
                                onClick={() => handleStartEdit(tx)}
                                title="Clique para editar"
                              >
                                {tx.type !== 'card_expense' ? '-' : ''}{formatCurrency(tx.amount)}
                              </span>
                            )}
                          </td>
                          {searchTarget !== null && (
                            <td className={`px-4 py-2 text-right font-mono whitespace-nowrap text-xs ${diff !== null && Math.abs(diff) < 0.02 ? 'text-green-600 font-bold' : 'text-gray-400'}`}>
                              {diff !== null ? `${diff >= 0 ? '+' : ''}${diff.toFixed(2)}` : ''}
                            </td>
                          )}
                          <td className="px-4 py-2 text-center">
                            {isEditing ? (
                              <div className="flex gap-1 justify-center">
                                <button
                                  onClick={() => handleSaveEdit(tx.id)}
                                  className="text-green-600 hover:text-green-800 font-bold text-xs"
                                >
                                  OK
                                </button>
                                <button
                                  onClick={() => setEditingId(null)}
                                  className="text-gray-400 hover:text-gray-600 text-xs"
                                >
                                  X
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => handleDeleteTransaction(tx.id, tx.description)}
                                className="text-red-400 hover:text-red-600 text-xs"
                              >
                                excluir
                              </button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {sortedTransactions.length === 0 && (
                <div className="text-center py-8 text-gray-500">Nenhuma transacao nesta fatura</div>
              )}
            </div>
          </>
        )}

        {!reviewData && !loadingReview && selectedCard && selectedInvoice && (
          <div className="text-center py-8 text-gray-500">Selecione uma fatura para revisar</div>
        )}

        {!selectedCard && (
          <div className="text-center py-12 text-gray-400">
            <p className="text-lg">Selecione um cartao e uma fatura para comecar a revisao</p>
          </div>
        )}

        {/* Modal Adicionar Transacao */}
        {showAddModal && reviewData && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
              <h3 className="text-xl font-bold mb-4">Adicionar Transacao</h3>
              <p className="text-sm text-gray-500 mb-4">
                Periodo: {formatDate(reviewData.period.start)} a {formatDate(reviewData.period.end)}
              </p>
              <form onSubmit={handleAddTransaction} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Descricao</label>
                  <input
                    type="text"
                    value={newTx.description}
                    onChange={(e) => setNewTx({ ...newTx, description: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Valor (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newTx.amount}
                    onChange={(e) => setNewTx({ ...newTx, amount: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Data</label>
                  <input
                    type="date"
                    value={newTx.date}
                    onChange={(e) => setNewTx({ ...newTx, date: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                    min={reviewData.period.start}
                    max={reviewData.period.end}
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Categoria (opcional)</label>
                  <select
                    value={newTx.category_id}
                    onChange={(e) => setNewTx({ ...newTx, category_id: e.target.value })}
                    className="w-full px-4 py-2 border rounded-lg"
                  >
                    <option value="">Sem categoria</option>
                    {categories.map((cat: any) => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setShowAddModal(false)} className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50">Cancelar</button>
                  <button type="submit" className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700">Adicionar</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
