import { TransactionModel } from '../models/transaction.model';
import { CreditCardModel } from '../models/creditCard.model';
import { CategoryModel } from '../models/category.model';
import { EncryptionService } from './encryption.service';
import pool from '../config/database';
import type { TransactionWithAmount, TransactionWithDetails, TransactionType, CreateTransactionRequest } from '../models/types';

export class TransactionService {
  /**
   * Criar transação (com suporte a parcelamento)
   */
  static async createTransaction(
    userId: string,
    data: CreateTransactionRequest
  ): Promise<TransactionWithAmount | TransactionWithAmount[]> {
    // Auto-categorização via keywords se category_id não fornecido
    if (!data.category_id && data.description) {
      const matchedCategory = await CategoryModel.findByKeyword(userId, data.description);
      if (matchedCategory) {
        data.category_id = matchedCategory.id;
      }
    }

    // Se for parcelado, criar múltiplas transações
    if (data.installments && data.installments > 1) {
      return this.createInstallmentTransactions(userId, data);
    }

    // Transação simples - criar data ao meio-dia para evitar problema de timezone
    const dateStr = typeof data.transaction_date === 'string' ? data.transaction_date : data.transaction_date.toISOString().split('T')[0];
    const [year, month, day] = dateStr.split('-');
    const transactionDate = new Date(parseInt(year), parseInt(month) - 1, parseInt(day), 12, 0, 0);

    return await TransactionModel.create(userId, {
      type: data.type,
      description: data.description,
      amount: data.amount,
      category_id: data.category_id,
      transaction_date: transactionDate,
      due_date: data.due_date ? new Date(data.due_date) : undefined,
      credit_card_id: data.credit_card_id,
      bank_account_id: data.bank_account_id,
      is_recurring: data.is_recurring,
      recurrence_frequency: data.recurrence_frequency,
      recurrence_end_date: data.recurrence_end_date ? new Date(data.recurrence_end_date) : undefined,
      recurrence_total_months: data.recurrence_total_months,
      notes: data.notes,
      tags: data.tags
    });
  }

  /**
   * Criar transações parceladas
   */
  private static async createInstallmentTransactions(
    userId: string,
    data: CreateTransactionRequest
  ): Promise<TransactionWithAmount[]> {
    if (!data.installments || data.installments < 2) {
      throw new Error('Número de parcelas inválido');
    }

    // Criar data ao meio-dia para evitar problema de timezone
    const dateStr = typeof data.transaction_date === 'string' ? data.transaction_date : data.transaction_date.toISOString().split('T')[0];
    const [year, month, day] = dateStr.split('-');
    const baseDate = new Date(parseInt(year), parseInt(month) - 1, parseInt(day), 12, 0, 0);
    // Arredondamento como bancos: resto vai na 1ª parcela
    const totalCents = Math.round(data.amount * 100);
    const baseCents = Math.floor(totalCents / data.installments);
    const remainderCents = totalCents - baseCents * data.installments;

    // Criar transação pai
    const parent = await TransactionModel.create(userId, {
      type: data.type,
      description: `${data.description} (${data.installments}x)`,
      amount: data.amount,
      category_id: data.category_id,
      transaction_date: baseDate,
      installments: data.installments,
      current_installment: 0, // Pai não é uma parcela
      credit_card_id: data.credit_card_id,
      bank_account_id: data.bank_account_id,
      notes: data.notes,
      tags: data.tags
    });

    // Criar parcelas
    const installments: TransactionWithAmount[] = [];

    for (let i = 1; i <= data.installments; i++) {
      const installmentDate = new Date(baseDate);
      installmentDate.setMonth(installmentDate.getMonth() + (i - 1));

      const installment = await TransactionModel.create(userId, {
        type: data.type,
        description: `${data.description} (${i}/${data.installments})`,
        amount: (i === 1 ? baseCents + remainderCents : baseCents) / 100,
        category_id: data.category_id,
        transaction_date: installmentDate,
        installments: data.installments,
        current_installment: i,
        parent_transaction_id: parent.id,
        credit_card_id: data.credit_card_id,
        bank_account_id: data.bank_account_id
      });

      installments.push(installment);
    }

    return [parent, ...installments];
  }

  /**
   * Endpoint rápido para automação (WhatsApp/n8n)
   * Cria gasto em cartão com descrição e valor
   */
  static async quickTransaction(
    userId: string,
    description: string,
    amount: number,
    creditCardId: string
  ): Promise<TransactionWithAmount> {
    // Verificar se cartão existe
    const card = await CreditCardModel.findById(creditCardId, userId);
    if (!card) {
      throw new Error('Cartão não encontrado');
    }

    // Criar transação
    return await TransactionModel.create(userId, {
      type: 'card_expense',
      description,
      amount,
      transaction_date: new Date(),
      credit_card_id: creditCardId
    });
  }

  /**
   * Listar transações com filtros
   */
  static async listTransactions(
    userId: string,
    filters?: {
      type?: TransactionType;
      category_id?: string;
      credit_card_id?: string;
      bank_account_id?: string;
      start_date?: string;
      end_date?: string;
      is_paid?: boolean;
    }
  ): Promise<TransactionWithAmount[]> {
    return await TransactionModel.findByUserId(userId, {
      ...filters,
      start_date: filters?.start_date ? new Date(filters.start_date) : undefined,
      end_date: filters?.end_date ? new Date(filters.end_date) : undefined
    });
  }

  /**
   * Buscar transação por ID
   */
  static async getTransaction(id: string, userId: string): Promise<TransactionWithAmount | null> {
    return await TransactionModel.findById(id, userId);
  }

  /**
   * Atualizar transação
   * Se for uma transação parcelada e mudar descrição/categoria, propaga para todas
   * Se for uma transação recorrente e mudar descrição/categoria, propaga para todas as ocorrências
   */
  static async updateTransaction(
    id: string,
    userId: string,
    data: Partial<{
      description: string;
      amount: number;
      category_id: string;
      due_date: string;
      is_paid: boolean;
      notes: string;
      tags: string[];
    }>
  ): Promise<TransactionWithAmount | null> {
    // Buscar a transação para verificar tipo
    const transaction = await pool.query<any>(
      `SELECT current_installment, parent_transaction_id, installments, is_recurring, description, type, transaction_date
       FROM transactions WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (transaction.rows.length === 0) {
      return null;
    }

    const { current_installment, parent_transaction_id, installments, is_recurring, description, type, transaction_date } = transaction.rows[0];

    // Se mudou valor, descrição ou categoria, verificar se é parcelado e propagar
    if (data.amount !== undefined || data.description !== undefined || data.category_id !== undefined) {
      // Se é uma transação parcelada (tem parent ou é pai com >1 parcela)
      if ((parent_transaction_id || installments > 1) && data.amount !== undefined) {
        // Buscar o pai
        const parentId = parent_transaction_id || id;
        const parent = await pool.query<any>(
          `SELECT id, installments FROM transactions WHERE id = $1 AND user_id = $2`,
          [parentId, userId]
        );

        if (parent.rows.length > 0 && parent.rows[0].installments > 1) {
          const totalInstallments = parent.rows[0].installments;

          // Arredondamento como bancos: resto vai na 1ª parcela
          const totalCents = Math.round(data.amount * 100);
          const baseCents = Math.floor(totalCents / totalInstallments);
          const remainderCents = totalCents - baseCents * totalInstallments;
          const baseAmount = baseCents / 100;
          const firstAmount = (baseCents + remainderCents) / 100;

          const encryptedBase = EncryptionService.encryptAmount(baseAmount);

          // Atualizar valor de todas as parcelas com o valor base
          await pool.query(
            `UPDATE transactions
             SET amount_encrypted = $1, amount_iv = $2
             WHERE parent_transaction_id = $3 AND user_id = $4`,
            [encryptedBase.encrypted, encryptedBase.iv, parentId, userId]
          );

          // Resto do arredondamento vai na 1ª parcela
          if (remainderCents > 0) {
            const encryptedFirst = EncryptionService.encryptAmount(firstAmount);
            await pool.query(
              `UPDATE transactions
               SET amount_encrypted = $1, amount_iv = $2
               WHERE parent_transaction_id = $3 AND user_id = $4 AND current_installment = 1`,
              [encryptedFirst.encrypted, encryptedFirst.iv, parentId, userId]
            );
          }

          const encryptedTotal = EncryptionService.encryptAmount(data.amount);

          // Atualizar o total na transação pai também
          await pool.query(
            `UPDATE transactions
             SET amount_encrypted = $1, amount_iv = $2
             WHERE id = $3 AND user_id = $4`,
            [encryptedTotal.encrypted, encryptedTotal.iv, parentId, userId]
          );

          // Recarregar a transação atualizada
          return await TransactionModel.findById(id, userId);
        }
      }

      // Se mudou descrição ou categoria em parcelas, propagar
      if (data.description !== undefined || data.category_id !== undefined) {
        if (parent_transaction_id || installments > 1) {
          await TransactionModel.updateWithChildren(id, userId, {
            description: data.description,
            category_id: data.category_id
          });
        }
        // Se é uma transação recorrente, propagar para todas as ocorrências futuras
        else if (is_recurring && (data.description !== undefined || data.category_id !== undefined)) {
          // Buscar todas as transações futuras com mesma descrição original, tipo e data de transação original
          const futureOccurrences = await pool.query<any>(
            `SELECT id FROM transactions
             WHERE user_id = $1
             AND type = $2
             AND description = $3
             AND is_recurring = true
             AND transaction_date >= $4
             AND id != $5`,
            [userId, type, description, transaction_date, id]
          );

          // Atualizar todas as ocorrências
          for (const row of futureOccurrences.rows) {
            await TransactionModel.update(row.id, userId, {
              description: data.description || description,
              category_id: data.category_id
            });
          }
        }
      }
    }

    // Atualizar os demais campos normalmente
    return await TransactionModel.update(id, userId, {
      ...data,
      due_date: data.due_date ? new Date(data.due_date) : undefined
    });
  }

  /**
   * Deletar transação (e parcelas se houver)
   */
  static async deleteTransaction(id: string, userId: string): Promise<boolean> {
    return await TransactionModel.delete(id, userId);
  }

  /**
   * Buscar informações das parcelas de uma transação
   */
  static async getInstallmentsInfo(transactionId: string, userId: string) {
    const info = await TransactionModel.getInstallmentsInfo(transactionId, userId);
    if (!info) return null;

    // Buscar info da fatura aberta
    const parent = await TransactionModel.findById(info.parentId, userId);
    let currentInvoice = null;

    if (parent?.credit_card_id) {
      const { InvoiceService } = await import('./invoice.service');
      const now = new Date();
      const invoice = await InvoiceService.getOrCreateInvoice(
        userId,
        parent.credit_card_id,
        now.getMonth() + 1,
        now.getFullYear()
      );
      currentInvoice = {
        status: invoice.status,
        closingDate: invoice.closing_date,
        dueDate: invoice.due_date
      };
    }

    return {
      ...info,
      currentInvoice
    };
  }

  /**
   * Buscar transações de um mês específico (visão mensal unificada)
   * LÓGICA: Mostrar quanto você ainda PODE gastar no mês
   * - Rendas RECORTES (is_recurring=true) como renda esperada
   * - Randas recebidas do mês
   * - Faturas que VENCEM no mês (não transações do mês!)
   * - Despesas avulsas do mês (recurring_bill, one_time_bill)
   * - Saldo ACUMULADO = soma de todos os saldos anteriores + saldo do mês atual
   */
  static async getMonthTransactions(
    userId: string,
    month: number,
    year: number
  ): Promise<{
    transactions: TransactionWithDetails[];
    invoices: Array<{
      id: string;
      cardName: string;
      status: string;
      dueDate: string;
      total: number;
      paid: number;
      remaining: number;
    }>;
    incomes: Array<{
      description: string;
      amount: number;
      type: string;
      date: string;
      source: 'recurring' | 'pontual';
    }>;
    savings: {
      movements: Array<any>;
      boxes: Array<any>;
    };
    summary: {
      expectedIncome: number;
      receivedIncome: number;
      totalInvoices: number;
      totalPaidInvoices: number;
      invoicesRemaining: number;
      totalOtherExpenses: number;
      accumulatedBalance: number;
      currentMonthBalance: number;
      byCategory: Array<{ name: string; amount: number; color: string | null }>;
      byCard: Array<{ name: string; amount: number }>;
    };
  }> {
    // GERAR AUTOMATICAMENTE RENDAS DO MÊS
    try {
      const { RecurringIncomeService } = await import('./recurring-income.service');
      await RecurringIncomeService.generateIncomeTransactionsForMonth(userId, month, year);
    } catch (error) {
      // Silencioso - não quebra a página se falhar
      console.error('Erro ao gerar rendas do mês:', error);
    }

    // GERAR AUTOMATICAMENTE ASSINATURAS DE CARTÃO DO MÊS
    try {
      const { RecurringExpenseService } = await import('./recurring-expense.service');
      await RecurringExpenseService.generateCardSubscriptionTransactionsForMonth(userId, month, year);
    } catch (error) {
      // Silencioso - não quebra a página se falhar
      console.error('Erro ao gerar assinaturas de cartão:', error);
    }

    // Período do mês civil
    const firstDayOfMonth = new Date(year, month - 1, 1);
    const lastDayOfMonth = new Date(year, month, 0, 23, 59, 59);

    // 1. Rendas ESPERADAS
    // Buscar na tabela recurring_incomes (rendas recorrentes configuradas)
    // IMPORTANTE: Só contar rendas que já estavam ativas no início do mês (start_date <= primeiro dia do mês)
    const monthStartStr = `${year}-${String(month).padStart(2, '0')}-01`;
    const monthEndStr = `${year}-${String(month).padStart(2, '0')}-${new Date(year, month, 0).getDate()}`;

    const recurringIncomesResult = await pool.query<any>(
      `SELECT ri.amount_encrypted, ri.amount_iv, ri.description, ri.is_active, ri.start_date, ri.end_date,
              ri.day_of_month, ri.day_type, ri.business_day_number
       FROM recurring_incomes ri
       WHERE ri.user_id = $1
       AND ri.is_active = true
       AND ri.start_date <= $2`,
      [userId, monthEndStr]
    );

    console.log('[MONTH TRANSACTIONS] recurring_incomes encontradas:', recurringIncomesResult.rows.length, 'para mês', month, 'ano', year);

    // Função auxiliar para calcular o N-ésimo dia útil do mês
    function getNthBusinessDay(businessYear: number, businessMonth: number, n: number): number {
      let businessDays = 0;
      let day = 1;
      const lastDay = new Date(businessYear, businessMonth, 0).getDate();

      while (day <= lastDay && businessDays < n) {
        const date = new Date(businessYear, businessMonth - 1, day);
        const dayOfWeek = date.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
          businessDays++;
          if (businessDays === n) {
            return day;
          }
        }
        day++;
      }
      return day - 1;
    }

    let expectedIncome = 0;
    for (const row of recurringIncomesResult.rows) {
      // Verifica se a renda ainda está válida (não expirou)
      if (row.end_date) {
        const endDate = new Date(row.end_date);
        const monthStart = new Date(year, month - 1, 1);
        if (endDate < monthStart) {
          console.log('[MONTH TRANSACTIONS] Renda expirada:', row.description, 'end_date:', row.end_date);
          continue;
        }
      }

      // Calcular a data que a renda cai neste mês
      const lastDayOfMonth = new Date(year, month, 0).getDate();
      let incomeDay: number;

      if (row.day_type === 'business_day' && row.business_day_number) {
        incomeDay = getNthBusinessDay(year, month, row.business_day_number);
      } else {
        incomeDay = row.day_of_month || 1;
        if (incomeDay > lastDayOfMonth) {
          incomeDay = lastDayOfMonth;
        }
      }

      const incomeDate = new Date(year, month - 1, incomeDay, 12, 0, 0);
      const incomeDateStr = incomeDate.toISOString().split('T')[0];

      // Verifica se start_date é DEPOIS da data que a renda cairia
      // Se start_date > incomeDate, significa que a renda começou depois do dia esperado
      // Então não conta como esperada neste mês
      const startDate = row.start_date instanceof Date ? row.start_date : new Date(row.start_date);
      const startDateStr = startDate.toISOString().split('T')[0];

      console.log('[MONTH TRANSACTIONS] Comparando start_date:', startDateStr, 'com data da renda:', incomeDateStr);
      if (startDateStr > incomeDateStr) {
        console.log('[MONTH TRANSACTIONS] Renda começou depois do dia esperado:', row.description, 'start_date:', startDateStr, 'dia esperado:', incomeDateStr);
        continue;
      }

      expectedIncome += EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);
      console.log('[MONTH TRANSACTIONS] Renda recorrente contada como esperada:', row.description, 'data:', incomeDateStr, 'valor:', expectedIncome);
    }

    console.log('[MONTH TRANSACTIONS] Renda esperada final:', expectedIncome);

    // 2. Rendas do mês (TODAS: recorrentes já geradas automaticamente + pontuais)
    const incomesResult = await pool.query<any>(
      `SELECT amount_encrypted, amount_iv, transaction_date, description, type FROM transactions
       WHERE user_id = $1
       AND type IN ('fixed_income', 'variable_income')
       AND transaction_date >= $2 AND transaction_date <= $3`,
      [userId, firstDayOfMonth, lastDayOfMonth]
    );

    let pontualIncome = 0;
    const incomeDetails: Array<{ description: string; amount: number; type: string; date: string; source: 'recurring' | 'pontual' }> = [];

    for (const row of incomesResult.rows) {
      const amount = EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);
      pontualIncome += amount;
      incomeDetails.push({
        description: row.description,
        amount,
        type: row.type,
        date: row.transaction_date.toISOString().split('T')[0],
        source: 'pontual'
      });
    }

    // Adicionar rendas recorrentes que NÃO geraram transaction (para mostrar na lista)
    for (const row of recurringIncomesResult.rows) {
      if (row.end_date) {
        const endDate = new Date(row.end_date);
        const monthStart = new Date(year, month - 1, 1);
        if (endDate < monthStart) continue;
      }

      const lastDayOfMonthNum = new Date(year, month, 0).getDate();
      let incomeDay: number;
      if (row.day_type === 'business_day' && row.business_day_number) {
        incomeDay = getNthBusinessDay(year, month, row.business_day_number);
      } else {
        incomeDay = row.day_of_month || 1;
        if (incomeDay > lastDayOfMonthNum) incomeDay = lastDayOfMonthNum;
      }

      const startDate = row.start_date instanceof Date ? row.start_date : new Date(row.start_date);
      const incomeDate = new Date(year, month - 1, incomeDay, 12, 0, 0);
      if (startDate > incomeDate) continue;

      const amount = EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);

      // Verificar se já existe uma transaction para essa renda recorrente
      const alreadyExists = incomeDetails.some(d =>
        d.description === row.description && d.source === 'pontual'
      );

      if (!alreadyExists) {
        incomeDetails.push({
          description: row.description,
          amount,
          type: 'fixed_income',
          date: incomeDate.toISOString().split('T')[0],
          source: 'recurring'
        });
      }
    }

    // Renda total: renda recorrente esperada + rendas pontuais que NÃO são duplicatas de recorrentes
    // Evitar contagem dupla: auto-geração cria transactions a partir de recurring_incomes,
    // então precisamos somar expectedIncome + apenas as rendas pontuais que não têm matching recurring
    const recurringDescriptions = new Set<string>();
    for (const row of recurringIncomesResult.rows) {
      // Aplicar mesmos filtros de validade que expectedIncome usa
      if (row.end_date) {
        const endDate = new Date(row.end_date);
        const monthStart = new Date(year, month - 1, 1);
        if (endDate < monthStart) continue;
      }
      const startDate = row.start_date instanceof Date ? row.start_date : new Date(row.start_date);
      const lastDayNum = new Date(year, month, 0).getDate();
      let incDay: number;
      if (row.day_type === 'business_day' && row.business_day_number) {
        incDay = getNthBusinessDay(year, month, row.business_day_number);
      } else {
        incDay = row.day_of_month || 1;
        if (incDay > lastDayNum) incDay = lastDayNum;
      }
      const incDate = new Date(year, month - 1, incDay, 12, 0, 0);
      if (startDate > incDate) continue;
      recurringDescriptions.add(row.description);
    }

    // Rendas pontuais que NÃO duplicam recorrentes
    let extraPontualIncome = 0;
    for (const row of incomesResult.rows) {
      if (!recurringDescriptions.has(row.description)) {
        extraPontualIncome += EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);
      }
    }

    const totalIncome = expectedIncome + extraPontualIncome;

    console.log('[MONTH TRANSACTIONS] Renda esperada (recorrentes):', expectedIncome);
    console.log('[MONTH TRANSACTIONS] Renda pontual extra (não-recorrentes):', extraPontualIncome);
    console.log('[MONTH TRANSACTIONS] Renda TOTAL do mês:', totalIncome);

    // 3. Faturas que VENCEM no mês (reference_month, reference_year)
    // IMPORTANTE: Criar faturas sob demanda para NUNCA ficar sem
    // Buscar todos os cartões ativos e garantir que têm fatura para o mês
    const allCardsResult = await pool.query<any>(
      `SELECT cc.id, cc.name, cc.closing_day, cc.due_day
       FROM credit_cards cc
       WHERE cc.user_id = $1 AND cc.is_active = true
       ORDER BY cc.name`,
      [userId]
    );

    const { InvoiceService } = await import('./invoice.service');

    const invoices: Array<{
      id: string | null;
      cardName: string;
      status: string;
      dueDate: string;
      total: number;
      paid: number;
      remaining: number;
    }> = [];

    let totalInvoices = 0;
    let totalPaidInvoices = 0;

    // Para cada cartão, garantir que tem fatura para o mês (criar se não existir)
    for (const card of allCardsResult.rows) {
      // getOrCreateInvoice garante que a fatura existe
      const invoice = await InvoiceService.getOrCreateInvoice(userId, card.id, month, year);

      // Buscar pagamentos
      const paymentsResult = await pool.query<any>(
        `SELECT ip.amount_encrypted, ip.amount_iv
         FROM invoice_payments ip
         WHERE ip.invoice_id = $1`,
        [invoice.id]
      );

      let paid = 0;
      for (const row of paymentsResult.rows) {
        paid += EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);
      }

      // Calcular total
      let total = 0;
      if (invoice.status === 'open') {
        total = await InvoiceService.calculateCurrentAmount(userId, card.id, month, year);
      } else if (invoice.total_amount) {
        total = invoice.total_amount;
      }

      // Limitar paid ao total (evita negativo por pagamento duplicado)
      paid = Math.round(Math.min(paid, total) * 100) / 100;
      const remaining = total - paid;

      // Só adicionar se tiver valor (total > 0 ou já tem pagamentos)
      if (total > 0 || paid > 0) {
        invoices.push({
          id: invoice.id,
          cardName: card.name,
          status: invoice.status,
          dueDate: invoice.due_date?.toISOString().split('T')[0] || '',
          total,
          paid,
          remaining
        });

        totalInvoices += total;
        totalPaidInvoices += paid;
      }
    }

    // 4. Despesas avulsas do mês (EXCETO card_expense)
    const otherExpensesResult = await pool.query<any>(
      `SELECT t.id, t.type, t.description, t.transaction_date, t.installments, t.current_installment, t.parent_transaction_id,
              t.amount_encrypted, t.amount_iv, t.is_paid,
              c.name as category_name, c.color as category_color,
              ba.name as bank_account_name
       FROM transactions t
       LEFT JOIN categories c ON t.category_id = c.id
       LEFT JOIN bank_accounts ba ON t.bank_account_id = ba.id
       WHERE t.user_id = $1
       AND t.type IN ('one_time_bill', 'recurring_bill', 'recurring_bill_limited')
       AND t.transaction_date >= $2 AND t.transaction_date <= $3
       AND (t.installments = 1 OR t.parent_transaction_id IS NOT NULL)
       ORDER BY t.transaction_date DESC`,
      [userId, firstDayOfMonth, lastDayOfMonth]
    );

    let totalOtherExpenses = 0;
    const transactions: TransactionWithDetails[] = [];
    const categoryMap = new Map<string, { amount: number; color: string | null }>();
    const cardMap = new Map<string, number>();

    for (const row of otherExpensesResult.rows) {
      const amount = EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);
      totalOtherExpenses += amount;

      const categoryName = row.category_name || 'Sem categoria';
      if (categoryMap.has(categoryName)) {
        categoryMap.get(categoryName)!.amount += amount;
      } else {
        categoryMap.set(categoryName, {
          color: row.category_color,
          amount
        });
      }

      transactions.push({
        ...row,
        amount
      });
    }

    // 4.1 Despesas RECORRENTES esperadas para o mês (da tabela recurring_expenses)
    const { RecurringExpenseService } = await import('./recurring-expense.service');
    const recurringExpenses = await RecurringExpenseService.getExpectedExpensesForMonth(userId, month, year);

    // Verificar quais despesas recorrentes já têm transação criada no mês
    for (const item of recurringExpenses.items) {
      // Verificar se já existe uma transação com a mesma descrição no mês
      const existingTransaction = transactions.find(t =>
        t.description === item.description &&
        t.type === 'recurring_bill'
      );

      if (!existingTransaction) {
        // Adicionar despesa recorrente esperada
        totalOtherExpenses += item.amount;

        const categoryName = 'Contas'; // Default para despesas recorrentes
        if (categoryMap.has(categoryName)) {
          categoryMap.get(categoryName)!.amount += item.amount;
        } else {
          categoryMap.set(categoryName, {
            color: '#6B7280',
            amount: item.amount
          });
        }

        // Adicionar como transação virtual (esperada)
        transactions.push({
          id: `recurring-${item.description}-${month}-${year}`,
          recurring_expense_id: item.id,
          type: 'recurring_bill',
          description: item.description,
          transaction_date: new Date(year, month - 1, item.day),
          amount: item.amount,
          is_paid: false,
          category_name: categoryName,
          category_color: '#6B7280',
        } as unknown as TransactionWithDetails);
      }
    }

    // Buscar transações das faturas para mostrar na lista
    for (const invoice of invoices) {
      // Buscar closing_date da fatura
      const invoiceDetail = await pool.query<any>(
        `SELECT ci.credit_card_id, ci.closing_date, cc.closing_day, cc.due_day
         FROM card_invoices ci
         INNER JOIN credit_cards cc ON ci.credit_card_id = cc.id
         WHERE ci.id = $1`,
        [invoice.id]
      );

      if (invoiceDetail.rows.length === 0) continue;

      const invoiceData = invoiceDetail.rows[0];
      // Usar getInvoicePeriod para consistência (compras no closing_day vão pra próxima fatura)
      const period = InvoiceService.getInvoicePeriod(month, year, invoiceData.closing_day);
      const startDate = period.startDate;
      const closingDate = period.endDate;

      const invoiceTransactions = await pool.query<any>(
        `SELECT t.id, t.type, t.description, t.transaction_date, t.installments, t.current_installment, t.parent_transaction_id,
                t.amount_encrypted, t.amount_iv, t.is_paid,
                c.name as category_name, c.color as category_color,
                cc.name as credit_card_name
         FROM transactions t
         LEFT JOIN categories c ON t.category_id = c.id
         LEFT JOIN credit_cards cc ON t.credit_card_id = cc.id
         WHERE t.credit_card_id = $1
         AND t.transaction_date > $2
         AND t.transaction_date <= $3
         AND t.type IN ('card_expense', 'one_time_bill')
         AND (t.installments = 1 OR t.parent_transaction_id IS NOT NULL OR t.installments IS NULL)
         ORDER BY t.transaction_date DESC`,
        [invoiceData.credit_card_id, startDate, closingDate]
      );

      for (const row of invoiceTransactions.rows) {
        const amount = EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);

        // Agrupar por cartão
        if (row.credit_card_name) {
          cardMap.set(row.credit_card_name, (cardMap.get(row.credit_card_name) || 0) + amount);
        }

        // Agrupar por categoria
        const catName = row.category_name || 'Sem categoria';
        if (categoryMap.has(catName)) {
          categoryMap.get(catName)!.amount += amount;
        } else {
          categoryMap.set(catName, {
            color: row.category_color,
            amount
          });
        }

        transactions.push({
          ...row,
          amount
        });
      }
    }

    // 5. Calcular saldo ACUMULADO
    // Buscar TODOS os meses até o mês atual para calcular o acumulado
    const allMonthsResult = await pool.query<any>(
      `SELECT DISTINCT reference_month, reference_year
       FROM card_invoices
       WHERE user_id = $1
       AND (reference_year < $2 OR (reference_year = $2 AND reference_month <= $3))
       ORDER BY reference_year, reference_month`,
      [userId, year, month]
    );

    let accumulatedBalance = 0;

    // Para cada mês anterior, calcular o saldo e acumular
    for (const monthRow of allMonthsResult.rows) {
      const m = monthRow.reference_month;
      const y = monthRow.reference_year;

      // Se é o mês atual, já calculamos o saldo, só acumula
      if (m === month && y === year) {
        // Usar o TOTAL de faturas, não o que falta pagar
        const currentSaldo = totalIncome - totalInvoices - totalOtherExpenses;
        accumulatedBalance += currentSaldo;
        console.log('[MONTH TRANSACTIONS] Mês atual', m, y, 'saldo:', currentSaldo, 'acumulado ficou:', accumulatedBalance);
        continue;
      }

      // Para meses anteriores, calcular o saldo
      const monthFirstDay = new Date(y, m - 1, 1);
      const monthLastDay = new Date(y, m, 0, 23, 59, 59);

      // Rendas pontuais do mês (transactions)
      const monthIncomes = await pool.query<any>(
        `SELECT amount_encrypted, amount_iv, description FROM transactions
         WHERE user_id = $1
         AND type IN ('fixed_income', 'variable_income')
         AND transaction_date >= $2 AND transaction_date <= $3`,
        [userId, monthFirstDay, monthLastDay]
      );

      let monthPontualIncome = 0;
      const monthPontualDescriptions = new Map<string, number>();
      for (const row of monthIncomes.rows) {
        const amt = EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);
        monthPontualIncome += amt;
        monthPontualDescriptions.set(row.description, (monthPontualDescriptions.get(row.description) || 0) + amt);
      }

      // Rendas recorrentes esperadas (recurring_incomes)
      const monthLastDayStr = `${y}-${String(m).padStart(2, '0')}-${new Date(y, m, 0).getDate()}`;
      const monthRecurringIncomes = await pool.query<any>(
        `SELECT ri.amount_encrypted, ri.amount_iv, ri.start_date, ri.description
         FROM recurring_incomes ri
         WHERE ri.user_id = $1
         AND ri.is_active = true
         AND ri.start_date <= $2
         AND (ri.end_date IS NULL OR ri.end_date >= $3)`,
        [userId, monthLastDayStr, `${y}-${String(m).padStart(2, '0')}-01`]
      );

      let monthExpectedIncome = 0;
      const monthRecurringDescs = new Set<string>();
      for (const row of monthRecurringIncomes.rows) {
        monthExpectedIncome += EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);
        monthRecurringDescs.add(row.description);
      }

      // Evitar contagem dupla: só somar rendas pontuais que NÃO têm matching recurring
      let monthExtraPontual = 0;
      for (const row of monthIncomes.rows) {
        if (!monthRecurringDescs.has(row.description)) {
          monthExtraPontual += EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);
        }
      }

      const monthIncome = monthExpectedIncome + monthExtraPontual;

      // Faturas do mês (soma o total das faturas - fechadas ou abertas)
      const monthInvoices = await pool.query<any>(
        `SELECT ci.credit_card_id, ci.total_amount_encrypted, ci.total_amount_iv, ci.status
         FROM card_invoices ci
         WHERE ci.user_id = $1
         AND ci.reference_month = $2 AND ci.reference_year = $3`,
        [userId, m, y]
      );

      let monthInvoicesTotal = 0;
      for (const row of monthInvoices.rows) {
        let total = 0;
        if (row.status === 'closed' || row.status === 'paid') {
          // Fatura fechada ou paga - usar valor armazenado
          if (row.total_amount_encrypted && row.total_amount_iv) {
            total = EncryptionService.decryptAmount(row.total_amount_encrypted, row.total_amount_iv);
          }
        } else {
          // Fatura aberta - calcular valor atual das transações
          const { InvoiceService } = await import('./invoice.service');
          total = await InvoiceService.calculateCurrentAmount(userId, row.credit_card_id, m, y);
        }
        monthInvoicesTotal += total;
      }

      // Outras despesas do mês
      const monthOtherExpenses = await pool.query<any>(
        `SELECT amount_encrypted, amount_iv FROM transactions
         WHERE user_id = $1
         AND type IN ('one_time_bill', 'recurring_bill', 'recurring_bill_limited')
         AND transaction_date >= $2 AND transaction_date <= $3
         AND (installments = 1 OR parent_transaction_id IS NOT NULL)`,
        [userId, monthFirstDay, monthLastDay]
      );

      let monthOtherExpensesTotal = 0;
      for (const row of monthOtherExpenses.rows) {
        monthOtherExpensesTotal += EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);
      }

      const monthBalance = monthIncome - monthInvoicesTotal - monthOtherExpensesTotal;
      accumulatedBalance += monthBalance;

      console.log('[MONTH TRANSACTIONS] Mês anterior', m, y, 'renda:', monthIncome, 'faturas:', monthInvoicesTotal, 'despesas:', monthOtherExpensesTotal, 'saldo:', monthBalance, 'acumulado ficou:', accumulatedBalance);
    }

    // Saldo do mês considera o TOTAL de despesas (não o que falta pagar)
    // Porque o dinheiro já foi comprometido, mesmo que ainda não tenha sido pago
    const invoicesRemaining = totalInvoices - totalPaidInvoices;
    const currentMonthBalance = totalIncome - totalInvoices - totalOtherExpenses;

    console.log('[MONTH TRANSACTIONS] Acumulado FINAL:', accumulatedBalance, 'mês atual:', currentMonthBalance, 'renda total:', totalIncome);
    console.log('[MONTH TRANSACTIONS] Faturas total:', totalInvoices, 'pagas:', totalPaidInvoices, 'restante:', invoicesRemaining);

    const byCategory = Array.from(categoryMap.entries())
      .map(([name, data]) => ({
        name,
        amount: data.amount,
        color: data.color
      }))
      .sort((a, b) => b.amount - a.amount);

    const byCard = Array.from(cardMap.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);

    // Sync month surplus into the default savings box and get summary
    const { SavingsService } = await import('./savings.service');
    await SavingsService.syncMonthSurplus(userId, month, year, currentMonthBalance);
    const savingsSummary = await SavingsService.getMonthSummary(userId, month, year);

    return {
      transactions,
      invoices,
      incomes: incomeDetails,
      savings: {
        movements: savingsSummary.movements,
        boxes: savingsSummary.boxes,
      },
      summary: {
        expectedIncome: totalIncome,
        receivedIncome: totalIncome,
        totalInvoices,
        totalPaidInvoices,
        invoicesRemaining,
        totalOtherExpenses,
        accumulatedBalance,
        currentMonthBalance,
        byCategory,
        byCard
      }
    };
  }

  /**
   * Adiantar parcelas para a fatura aberta do cartão
   */
  static async advanceInstallments(
    transactionId: string,
    userId: string,
    installmentsToAdvance: number[],
    discount?: number
  ): Promise<{ advanced: number; targetDate: string; discount?: number }> {
    const info = await TransactionModel.getInstallmentsInfo(transactionId, userId);
    if (!info) {
      throw new Error('Transação não encontrada');
    }

    // Buscar o credit_card_id da transação pai
    const parent = await TransactionModel.findById(info.parentId, userId);
    if (!parent || !parent.credit_card_id) {
      throw new Error('Cartão não encontrado na transação');
    }

    // Buscar a fatura aberta do cartão
    const { InvoiceService } = await import('./invoice.service');
    const now = new Date();
    const invoice = await InvoiceService.getOrCreateInvoice(
      userId,
      parent.credit_card_id,
      now.getMonth() + 1,
      now.getFullYear()
    );

    // Se a fatura atual está fechada, pegar a próxima
    let targetDate: Date;
    if (invoice.status === 'open') {
      // Mover para um dia antes do fechamento da fatura aberta
      targetDate = new Date(invoice.closing_date);
      targetDate.setDate(targetDate.getDate() - 1);
    } else {
      // Fatura fechada, usar data de hoje (vai para próxima fatura)
      targetDate = now;
    }

    let advancedCount = 0;

    for (const installmentNumber of installmentsToAdvance) {
      const count = await TransactionModel.advanceInstallments(
        info.parentId,
        userId,
        installmentNumber,
        installmentNumber,
        targetDate
      );
      advancedCount += count;
    }

    // Se houver desconto, criar uma transação de renda (desconto de adiantamento)
    if (discount && discount > 0) {
      await TransactionModel.create(userId, {
        type: 'variable_income',
        description: `Desconto no adiantamento - ${parent.description}`,
        amount: discount,
        transaction_date: targetDate,
        credit_card_id: parent.credit_card_id,
        notes: `Desconto de R$ ${discount.toFixed(2)} no adiantamento de ${installmentsToAdvance.length} parcela(s)`
      });
    }

    return {
      advanced: advancedCount,
      targetDate: targetDate.toISOString().split('T')[0],
      discount
    };
  }
}
