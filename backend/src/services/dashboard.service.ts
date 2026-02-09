import pool from '../config/database';
import { EncryptionService } from './encryption.service';
import { InvoiceService } from './invoice.service';
import { TransactionService } from './transaction.service';
import type { DashboardResponse } from '../models/types';

export class DashboardService {
  /**
   * Obter dados do dashboard
   * USA A MESMA LÓGICA DA PÁGINA DE MÊS para manter consistência
   */
  static async getDashboard(userId: string): Promise<DashboardResponse> {
    const now = new Date();

    // FECHAR AUTOMATICAMENTE FATURAS VENCIDAS
    const overdueInvoices = await pool.query<any>(
      `SELECT ci.id FROM card_invoices ci
       WHERE ci.user_id = $1
       AND ci.status = 'open'
       AND ci.closing_date <= NOW()`,
      [userId]
    );

    for (const invoice of overdueInvoices.rows) {
      try {
        await InvoiceService.closeInvoice(invoice.id, userId);
      } catch (error) {
        console.error(`Erro ao fechar fatura ${invoice.id}:`, error);
      }
    }

    // GERAR AUTOMATICAMENTE RENDAS DO MÊS ATUAL
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    try {
      const { RecurringIncomeService } = await import('./recurring-income.service');
      await RecurringIncomeService.generateIncomeTransactionsForMonth(userId, currentMonth, currentYear);
    } catch (error) {
      // Silencioso - não quebra o dashboard se falhar
      console.error('Erro ao gerar rendas do mês:', error);
    }

    // LÓGICA: Mostrar o MÊS DA PRÓXIMA FATURA RELEVANTE
    // Pegar o MENOR dia de fechamento dos cartões ativos
    const closingDayResult = await pool.query<any>(
      `SELECT MIN(closing_day) as min_closing_day FROM credit_cards
       WHERE user_id = $1 AND is_active = true`,
      [userId]
    );

    // Se não tem cartão, usar dia 1 (sempre mostra próximo mês)
    const fechamentoDia = closingDayResult.rows[0]?.min_closing_day || 1;

    let targetMonth = now.getMonth() + 1;
    let targetYear = now.getFullYear();

    if (now.getDate() > fechamentoDia) {
      targetMonth++;
      if (targetMonth > 12) {
        targetMonth = 1;
        targetYear++;
      }
    }

    // Usar a mesma função da página de mês para garantir consistência
    console.log('[DASHBOARD] Carregando dados para mês:', targetMonth, 'ano:', targetYear);
    const monthData = await TransactionService.getMonthTransactions(userId, targetMonth, targetYear);
    console.log('[DASHBOARD] Renda total:', monthData.summary.expectedIncome, 'Despesas:', monthData.summary.totalInvoices + monthData.summary.totalOtherExpenses);

    // Calcular despesas considerando pagamentos parciais
    // totalInvoices é o valor TOTAL das faturas
    // Precisamos subtrair o que já foi pago
    let totalPaidInvoices = 0;
    for (const invoice of monthData.invoices) {
      totalPaidInvoices += invoice.paid || 0;
    }

    // Despesas líquidas = faturas que faltam pagar + outras despesas
    const invoicesRemaining = monthData.summary.totalInvoices - totalPaidInvoices;
    const netExpenses = invoicesRemaining + monthData.summary.totalOtherExpenses;

    const expectedIncome = monthData.summary.expectedIncome;
    const receivedIncome = monthData.summary.receivedIncome;
    const totalIncome = Math.max(expectedIncome, receivedIncome);
    // Saldo do mês = renda - despesas (só do mês, sem acumulado)
    const balance = monthData.summary.currentMonthBalance;

    // Top categorias - usar dados do monthData
    const topCategories = monthData.summary.byCategory
      .slice(0, 5)
      .map(cat => ({
        categoryName: cat.name,
        categoryColor: cat.color,
        amount: cat.amount,
        percentage: netExpenses > 0 ? (cat.amount / netExpenses) * 100 : 0
      }));

    // Próximas despesas (30 dias)
    const thirtyDaysLater = new Date(now);
    thirtyDaysLater.setDate(thirtyDaysLater.getDate() + 30);

    const upcomingResult = await pool.query<any>(
      `SELECT t.id, t.description, t.amount_encrypted, t.amount_iv,
              t.due_date, t.type, c.name as card_name
       FROM transactions t
       LEFT JOIN credit_cards c ON t.credit_card_id = c.id
       WHERE t.user_id = $1
       AND t.due_date IS NOT NULL
       AND t.due_date >= $2
       AND t.due_date <= $3
       AND t.is_paid = false
       ORDER BY t.due_date ASC
       LIMIT 10`,
      [userId, now, thirtyDaysLater]
    );

    const upcomingExpenses = upcomingResult.rows.map(row => ({
      id: row.id,
      description: row.description,
      amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv),
      dueDate: row.due_date,
      type: row.type,
      creditCardName: row.card_name
    }));

    // Transações recentes
    const recentResult = await pool.query<any>(
      `SELECT t.*, c.name as category_name, c.color as category_color,
              cc.name as card_name, ba.name as bank_name
       FROM transactions t
       LEFT JOIN categories c ON t.category_id = c.id
       LEFT JOIN credit_cards cc ON t.credit_card_id = cc.id
       LEFT JOIN bank_accounts ba ON t.bank_account_id = ba.id
       WHERE t.user_id = $1
       ORDER BY t.transaction_date DESC, t.created_at DESC
       LIMIT 10`,
      [userId]
    );

    const recentTransactions = recentResult.rows.map(row => ({
      ...row,
      amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv),
      category_name: row.category_name,
      category_color: row.category_color,
      category_icon: null,
      credit_card_name: row.card_name,
      bank_account_name: row.bank_name
    }));

    // Resumo dos cartões
    const cardsResult = await pool.query<any>(
      `SELECT cc.id, cc.name, cc.credit_limit_encrypted, cc.credit_limit_iv,
              cc.due_day, cc.closing_day
       FROM credit_cards cc
       WHERE cc.user_id = $1 AND cc.is_active = true`,
      [userId]
    );

    const creditCards = await Promise.all(
      cardsResult.rows.map(async card => {
        const creditLimit = card.credit_limit_encrypted && card.credit_limit_iv
          ? EncryptionService.decryptAmount(card.credit_limit_encrypted, card.credit_limit_iv)
          : null;

        // Determinar quais faturas mostrar:
        // - A fatura que fechou (mês atual se dia > closing_day, ou mês anterior se dia <= closing_day)
        // - A fatura atual (acumulando)
        const currentMonth = now.getMonth() + 1; // 1-12
        const currentYear = now.getFullYear();

        let closedMonth = currentMonth;
        let closedYear = currentYear;

        let openMonth = currentMonth;
        let openYear = currentYear;

        if (now.getDate() > card.closing_day) {
          // Fechamento já passou neste mês
          // Fatura fechada = mês atual
          // Fatura atual = próximo mês
          openMonth = currentMonth + 1;
          if (openMonth > 12) {
            openMonth = 1;
            openYear++;
          }
        } else {
          // Fechamento ainda não passou
          // Fatura fechada = mês anterior
          // Fatura atual = mês atual
          closedMonth = currentMonth - 1;
          if (closedMonth < 1) {
            closedMonth = 12;
            closedYear--;
          }
        }

        // Meses que queremos mostrar
        const monthsToShow = [
          { month: closedMonth, year: closedYear }, // Fatura que fechou
          { month: openMonth, year: openYear }      // Fatura atual
        ];

        // Buscar faturas existentes
        const invoicesResult = await pool.query<any>(
          `SELECT id, total_amount_encrypted, total_amount_iv,
                  paid_amount_encrypted, paid_amount_iv,
                  due_date, status, closing_date, reference_month, reference_year
           FROM card_invoices
           WHERE user_id = $1 AND credit_card_id = $2
           AND (
             (reference_year = $3 AND reference_month = $4) OR
             (reference_year = $5 AND reference_month = $6)
           )`,
          [userId, card.id, closedYear, closedMonth, openYear, openMonth]
        );

        // Mapa de faturas existentes
        const existingInvoices = new Map<string, any>();
        for (const invoice of invoicesResult.rows) {
          const key = `${invoice.reference_year}-${invoice.reference_month}`;
          existingInvoices.set(key, invoice);
        }

        const monthNames = ['', 'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
                            'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

        // Processar cada mês que queremos mostrar
        const invoices: any[] = [];

        for (const { month, year } of monthsToShow) {
          const key = `${year}-${month}`;
          const existing = existingInvoices.get(key);

          if (existing) {
            // Fatura existe no banco
            let amount = 0;
            if (existing.status === 'closed' || existing.status === 'paid') {
              if (existing.total_amount_encrypted && existing.total_amount_iv) {
                amount = EncryptionService.decryptAmount(
                  existing.total_amount_encrypted,
                  existing.total_amount_iv
                );
              }
            } else {
              amount = await InvoiceService.calculateCurrentAmount(
                userId, card.id, month, year
              );
            }

            // Calcular valor pago
            const paid = (existing.paid_amount_encrypted && existing.paid_amount_iv)
              ? EncryptionService.decryptAmount(existing.paid_amount_encrypted, existing.paid_amount_iv)
              : 0;
            const remaining = amount - paid;

            invoices.push({
              id: existing.id,
              month,
              year,
              monthName: monthNames[month],
              amount,
              paid,
              remaining,
              dueDate: existing.due_date,
              closingDate: existing.closing_date,
              status: existing.status
            });
          } else {
            // Fatura não existe, criar virtual
            const amount = await InvoiceService.calculateCurrentAmount(
              userId, card.id, month, year
            );

            // Calcular due_date ao meio-dia para evitar problema de timezone
            let dueDate = new Date(year, month - 1, card.due_day, 12, 0, 0);
            if (card.due_day < card.closing_day) {
              dueDate.setMonth(dueDate.getMonth() + 1);
            }

            invoices.push({
              id: null,
              month,
              year,
              monthName: monthNames[month],
              amount,
              paid: 0,
              remaining: amount,
              dueDate,
              closingDate: new Date(year, month - 1, card.closing_day, 12, 0, 0),
              status: 'open'
            });
          }
        }

        // Filtrar: não mostrar faturas virtuais com R$ 0,00
        const filteredInvoices = invoices.filter(inv => !(inv.id === null && inv.amount === 0));

        // Ordenar por data (mais recente primeiro)
        filteredInvoices.sort((a, b) => {
          if (a.year !== b.year) return b.year - a.year;
          return b.month - a.month;
        });

        // Calcular uso total do limite - considerar TODAS as faturas não pagas, não apenas as mostradas
        // Buscar todas as faturas do cartão para cálculo correto do limite
        const allInvoicesResult = await pool.query<any>(
          `SELECT id, total_amount_encrypted, total_amount_iv,
                  paid_amount_encrypted, paid_amount_iv, status,
                  reference_month, reference_year
           FROM card_invoices
           WHERE user_id = $1 AND credit_card_id = $2`,
          [userId, card.id]
        );

        let totalUnpaid = 0;
        for (const inv of allInvoicesResult.rows) {
          if (inv.status === 'paid') continue;

          let amount = 0;
          if (inv.total_amount_encrypted && inv.total_amount_iv) {
            amount = EncryptionService.decryptAmount(inv.total_amount_encrypted, inv.total_amount_iv);
          } else {
            // Fatura aberta - calcular valor atual
            const month = inv.reference_month;
            const year = inv.reference_year;
            amount = await InvoiceService.calculateCurrentAmount(userId, card.id, month, year);
          }

          const paid = (inv.paid_amount_encrypted && inv.paid_amount_iv)
            ? EncryptionService.decryptAmount(inv.paid_amount_encrypted, inv.paid_amount_iv)
            : 0;

          totalUnpaid += (amount - paid);
        }

        return {
          id: card.id,
          name: card.name,
          creditLimit,
          usagePercentage: creditLimit ? (totalUnpaid / creditLimit) * 100 : null,
          invoices: filteredInvoices // Mostrar todas as faturas filtradas
        };
      })
    );

    return {
      currentMonth: {
        month: targetMonth,
        year: targetYear,
        expectedIncome,
        receivedIncome,
        totalIncome,
        totalExpenses: netExpenses,
        balance,
        topCategories
      },
      upcomingExpenses,
      recentTransactions,
      creditCards
    };
  }
}
