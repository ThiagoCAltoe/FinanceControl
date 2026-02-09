import pool from '../config/database';
import { EncryptionService } from './encryption.service';
import type { CardInvoice, CardInvoiceWithAmounts, InvoiceStatus } from '../models/types';

export class InvoiceService {
  /**
   * Garantir que as faturas dos últimos meses existam
   * Cria automaticamente se não existirem
   * Cria faturas para todos os meses que têm transações futuras
   */
  static async ensureInvoicesExist(
    userId: string,
    creditCardId: string
  ): Promise<void> {
    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    // Buscar closing_day do cartão
    const cardResult = await pool.query<any>(
      `SELECT closing_day, due_day FROM credit_cards WHERE id = $1`,
      [creditCardId]
    );

    if (cardResult.rows.length === 0) return;
    const { closing_day, due_day } = cardResult.rows[0];

    // Buscar todos os meses que têm transações futuras
    const transactionsResult = await pool.query<any>(
      `SELECT DISTINCT
         EXTRACT(MONTH FROM transaction_date) as month,
         EXTRACT(YEAR FROM transaction_date) as year
       FROM transactions
       WHERE user_id = $1
       AND credit_card_id = $2
       AND transaction_date >= $3
       ORDER BY year, month`,
      [userId, creditCardId, new Date(currentYear, currentMonth - 1, 1)]
    );

    // Criar set de meses únicos
    const monthsSet = new Set<string>();
    for (const row of transactionsResult.rows) {
      const month = Math.floor(row.month);
      const year = Math.floor(row.year);
      monthsSet.add(`${year}-${month}`);
    }

    // Sempre incluir mês atual e próximo
    monthsSet.add(`${currentYear}-${currentMonth}`);
    if (now.getDate() > closing_day) {
      let nextMonth = currentMonth + 1;
      let nextYear = currentYear;
      if (nextMonth > 12) {
        nextMonth = 1;
        nextYear++;
      }
      monthsSet.add(`${nextYear}-${nextMonth}`);
    }

    // Criar faturas para todos os meses
    for (const key of monthsSet) {
      const [year, month] = key.split('-').map(Number);
      await this.getOrCreateInvoice(userId, creditCardId, month, year);
    }
  }

  /**
   * Calcular período da fatura baseado no closing_day
   * Uma fatura de Janeiro com closing_day=10 inclui transações de 11/12 até 10/01
   * Cria datas ao meio-dia para evitar problema de timezone
   */
  static getInvoicePeriod(
    referenceMonth: number,
    referenceYear: number,
    closingDay: number
  ): { startDate: Date; endDate: Date } {
    // Compras no dia de fechamento vão para a PRÓXIMA fatura
    // Período: do dia de fechamento do mês anterior até dia anterior ao fechamento do mês de referência
    // Ex: fechamento dia 8, fatura março = 8/fev a 7/mar
    // Usando (closingDay - 1) com comparações > e <= no meio-dia:
    //   startDate = dia (closingDay - 1) do mês anterior ao meio-dia → com > inclui a partir do closingDay
    //   endDate = dia (closingDay - 1) do mês de referência ao meio-dia → com <= inclui até closingDay - 1
    const endDate = new Date(referenceYear, referenceMonth - 1, closingDay - 1, 12, 0, 0);

    let prevMonth = referenceMonth - 1;
    let prevYear = referenceYear;
    if (prevMonth < 1) {
      prevMonth = 12;
      prevYear--;
    }
    const startDate = new Date(prevYear, prevMonth - 1, closingDay - 1, 12, 0, 0);

    return { startDate, endDate };
  }

  /**
   * Criar ou obter fatura do mês para um cartão
   */
  static async getOrCreateInvoice(
    userId: string,
    creditCardId: string,
    referenceMonth: number,
    referenceYear: number
  ): Promise<CardInvoiceWithAmounts> {
    // Buscar fatura existente
    const existing = await pool.query<CardInvoice>(
      `SELECT * FROM card_invoices
       WHERE user_id = $1 AND credit_card_id = $2
       AND reference_month = $3 AND reference_year = $4`,
      [userId, creditCardId, referenceMonth, referenceYear]
    );

    if (existing.rows.length > 0) {
      const invoice = existing.rows[0];
      return this.decryptInvoice(invoice);
    }

    // Buscar dados do cartão
    const cardResult = await pool.query<any>(
      `SELECT closing_day, due_day FROM credit_cards WHERE id = $1`,
      [creditCardId]
    );

    if (cardResult.rows.length === 0) {
      throw new Error('Cartão não encontrado');
    }

    const { closing_day, due_day } = cardResult.rows[0];

    // Calcular closing_date e due_date ao meio-dia para evitar problema de timezone
    const closingDate = new Date(referenceYear, referenceMonth - 1, closing_day, 12, 0, 0);
    const dueDate = new Date(referenceYear, referenceMonth - 1, due_day, 12, 0, 0);

    // Se vencimento é antes do fechamento, vencimento é no mês seguinte
    if (due_day < closing_day) {
      dueDate.setMonth(dueDate.getMonth() + 1);
    }

    // Criar nova fatura
    const result = await pool.query<CardInvoice>(
      `INSERT INTO card_invoices (
        user_id, credit_card_id, reference_month, reference_year,
        closing_date, due_date, status
      ) VALUES ($1, $2, $3, $4, $5, $6, 'open')
      RETURNING *`,
      [userId, creditCardId, referenceMonth, referenceYear, closingDate, dueDate]
    );

    return this.decryptInvoice(result.rows[0]);
  }

  /**
   * Fechar fatura (calcular total e mudar status)
   */
  static async closeInvoice(invoiceId: string, userId: string): Promise<CardInvoiceWithAmounts> {
    // Buscar fatura
    const invoice = await pool.query<CardInvoice>(
      `SELECT * FROM card_invoices WHERE id = $1 AND user_id = $2`,
      [invoiceId, userId]
    );

    if (invoice.rows.length === 0) {
      throw new Error('Fatura não encontrada');
    }

    if (invoice.rows[0].status !== 'open') {
      throw new Error('Fatura já foi fechada');
    }

    const currentInvoice = invoice.rows[0];

    // Buscar closing_day do cartão para calcular período
    const cardResult = await pool.query<any>(
      `SELECT closing_day FROM credit_cards WHERE id = $1`,
      [currentInvoice.credit_card_id]
    );

    const closingDay = cardResult.rows[0]?.closing_day || new Date(currentInvoice.closing_date).getDate();
    const { startDate, endDate } = this.getInvoicePeriod(
      currentInvoice.reference_month,
      currentInvoice.reference_year,
      closingDay
    );

    // Buscar despesas (card_expense) da fatura
    const expenses = await pool.query<any>(
      `SELECT amount_encrypted, amount_iv FROM transactions
       WHERE user_id = $1
       AND credit_card_id = $2
       AND transaction_date > $3
       AND transaction_date <= $4
       AND type = 'card_expense'
       AND (parent_transaction_id IS NOT NULL OR installments = 1 OR installments IS NULL)`,
      [userId, currentInvoice.credit_card_id, startDate, endDate]
    );

    // Buscar rendas (descontos) da fatura
    const incomes = await pool.query<any>(
      `SELECT amount_encrypted, amount_iv FROM transactions
       WHERE user_id = $1
       AND credit_card_id = $2
       AND transaction_date > $3
       AND transaction_date <= $4
       AND type IN ('fixed_income', 'variable_income')`,
      [userId, currentInvoice.credit_card_id, startDate, endDate]
    );

    // Somar despesas
    let totalExpenses = 0;
    for (const t of expenses.rows) {
      totalExpenses += EncryptionService.decryptAmount(t.amount_encrypted, t.amount_iv);
    }

    // Somar rendas (descontos)
    let totalIncomes = 0;
    for (const t of incomes.rows) {
      totalIncomes += EncryptionService.decryptAmount(t.amount_encrypted, t.amount_iv);
    }

    console.log('[CLOSE INVOICE] Fatura', currentInvoice.reference_month, '/', currentInvoice.reference_year);
    console.log('[CLOSE INVOICE] Período:', startDate.toISOString().split('T')[0], 'até', endDate.toISOString().split('T')[0]);
    console.log('[CLOSE INVOICE] Despesas:', expenses.rows.length, 'transações = R$', totalExpenses);
    console.log('[CLOSE INVOICE] Descontos:', incomes.rows.length, 'transações = R$', totalIncomes);

    // Total = Despesas - Rendas (descontos)
    let total = totalExpenses - totalIncomes;

    // Arredondar para 2 casas decimais
    total = Math.round(total * 100) / 100;

    // Recalcular paid_amount a partir dos pagamentos reais (invoice_payments)
    const paymentsResult = await pool.query<any>(
      `SELECT amount_encrypted, amount_iv FROM invoice_payments WHERE invoice_id = $1`,
      [invoiceId]
    );
    let paidAmount = 0;
    for (const p of paymentsResult.rows) {
      paidAmount += EncryptionService.decryptAmount(p.amount_encrypted, p.amount_iv);
    }
    paidAmount = Math.round(paidAmount * 100) / 100;

    // Se total é 0 ou já pagou tudo, marcar como paga
    let newStatus: InvoiceStatus = 'closed';
    if (total === 0 || paidAmount >= total) {
      newStatus = 'paid';
    }

    // Criptografar total
    const encryptedTotal = EncryptionService.encryptAmount(total);
    const encryptedPaid = EncryptionService.encryptAmount(paidAmount);

    // Atualizar fatura
    const updated = await pool.query<CardInvoice>(
      `UPDATE card_invoices
       SET status = $1,
           total_amount_encrypted = $2,
           total_amount_iv = $3,
           paid_amount_encrypted = $4,
           paid_amount_iv = $5,
           closed_at = NOW(),
           paid_at = CASE WHEN $6 THEN NOW() ELSE NULL END
       WHERE id = $7
       RETURNING *`,
      [newStatus, encryptedTotal.encrypted, encryptedTotal.iv, encryptedPaid.encrypted, encryptedPaid.iv, total === 0, invoiceId]
    );

    // Criar fatura do próximo mês
    const nextMonth = currentInvoice.reference_month === 12 ? 1 : currentInvoice.reference_month + 1;
    const nextYear = currentInvoice.reference_month === 12 ? currentInvoice.reference_year + 1 : currentInvoice.reference_year;

    await this.getOrCreateInvoice(userId, currentInvoice.credit_card_id, nextMonth, nextYear);

    return this.decryptInvoice(updated.rows[0]);
  }

  /**
   * Reabrir fatura fechada
   */
  static async reopenInvoice(invoiceId: string, userId: string): Promise<CardInvoiceWithAmounts> {
    // Buscar fatura
    const invoice = await pool.query<CardInvoice>(
      `SELECT * FROM card_invoices WHERE id = $1 AND user_id = $2`,
      [invoiceId, userId]
    );

    if (invoice.rows.length === 0) {
      throw new Error('Fatura não encontrada');
    }

    if (invoice.rows[0].status === 'open') {
      throw new Error('Fatura já está aberta');
    }

    // Reabrir: setar status para open e limpar total_amount
    const updated = await pool.query<CardInvoice>(
      `UPDATE card_invoices
       SET status = 'open', total_amount_encrypted = NULL, total_amount_iv = NULL
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [invoiceId, userId]
    );

    console.log('[REOPEN INVOICE] Fatura', invoice.rows[0].reference_month, '/', invoice.rows[0].reference_year, 'reaberta');

    return this.decryptInvoice(updated.rows[0]);
  }

  /**
   * Recalcular fatura: recalcula total das transações e paid dos pagamentos
   */
  static async recalculateInvoice(invoiceId: string, userId: string): Promise<CardInvoiceWithAmounts> {
    const invoice = await pool.query<CardInvoice>(
      `SELECT * FROM card_invoices WHERE id = $1 AND user_id = $2`,
      [invoiceId, userId]
    );

    if (invoice.rows.length === 0) {
      throw new Error('Fatura não encontrada');
    }

    // Se não está aberta, reabrir primeiro
    if (invoice.rows[0].status !== 'open') {
      await this.reopenInvoice(invoiceId, userId);
    }

    // Fechar (recalcula total e paid)
    const result = await this.closeInvoice(invoiceId, userId);

    // Se pagou mais que o total (bug antigo), limitar paid ao total
    if (result.paid_amount !== null && result.total_amount !== null && result.paid_amount > result.total_amount) {
      const cappedPaid = result.total_amount;
      const encryptedPaid = EncryptionService.encryptAmount(cappedPaid);
      await pool.query(
        `UPDATE card_invoices SET paid_amount_encrypted = $1, paid_amount_iv = $2 WHERE id = $3`,
        [encryptedPaid.encrypted, encryptedPaid.iv, invoiceId]
      );
      result.paid_amount = cappedPaid;
    }

    return result;
  }

  /**
   * Pagar fatura (total ou parcial)
   */
  static async payInvoice(
    invoiceId: string,
    userId: string,
    amount?: number,
    paymentDate?: Date,
    paymentMethod?: string,
    notes?: string
  ): Promise<CardInvoiceWithAmounts> {
    // Buscar fatura
    const invoice = await pool.query<CardInvoice>(
      `SELECT * FROM card_invoices WHERE id = $1 AND user_id = $2`,
      [invoiceId, userId]
    );

    if (invoice.rows.length === 0) {
      throw new Error('Fatura não encontrada');
    }

    const currentInvoice = invoice.rows[0];

    // Se não especificou valor, pagar o RESTANTE (total - já pago)
    if (amount === undefined) {
      let totalAmount: number;
      if (currentInvoice.total_amount_encrypted && currentInvoice.total_amount_iv) {
        totalAmount = EncryptionService.decryptAmount(
          currentInvoice.total_amount_encrypted,
          currentInvoice.total_amount_iv
        );
      } else {
        totalAmount = await this.calculateCurrentAmount(
          userId,
          currentInvoice.credit_card_id,
          currentInvoice.reference_month,
          currentInvoice.reference_year
        );
      }

      let alreadyPaid = 0;
      if (currentInvoice.paid_amount_encrypted && currentInvoice.paid_amount_iv) {
        alreadyPaid = EncryptionService.decryptAmount(
          currentInvoice.paid_amount_encrypted,
          currentInvoice.paid_amount_iv
        );
      }

      amount = Math.max(0, totalAmount - alreadyPaid);
      if (amount === 0) {
        throw new Error('Fatura já está paga');
      }
    }

    // Criptografar valor pago
    const encryptedAmount = EncryptionService.encryptAmount(amount);

    // Registrar pagamento
    await pool.query(
      `INSERT INTO invoice_payments (invoice_id, amount_encrypted, amount_iv, payment_date, payment_method, notes)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        invoiceId,
        encryptedAmount.encrypted,
        encryptedAmount.iv,
        paymentDate || new Date(),
        paymentMethod || null,
        notes || null
      ]
    );

    // Atualizar paid_amount da fatura
    let currentPaid = 0;
    if (currentInvoice.paid_amount_encrypted && currentInvoice.paid_amount_iv) {
      currentPaid = EncryptionService.decryptAmount(
        currentInvoice.paid_amount_encrypted,
        currentInvoice.paid_amount_iv
      );
    }

    const newPaidAmount = currentPaid + amount;
    const encryptedNewPaid = EncryptionService.encryptAmount(newPaidAmount);

    // Verificar se pagou tudo
    let newStatus: InvoiceStatus = currentInvoice.status;

    if (currentInvoice.total_amount_encrypted && currentInvoice.total_amount_iv) {
      const totalAmount = EncryptionService.decryptAmount(
        currentInvoice.total_amount_encrypted,
        currentInvoice.total_amount_iv
      );

      if (newPaidAmount >= totalAmount) {
        newStatus = 'paid';
      }
    }

    // Atualizar fatura
    const isPaid = newStatus === 'paid';
    const updated = await pool.query<CardInvoice>(
      `UPDATE card_invoices
       SET paid_amount_encrypted = $1,
           paid_amount_iv = $2,
           status = $3,
           paid_at = CASE WHEN $4 THEN NOW() ELSE paid_at END
       WHERE id = $5
       RETURNING *`,
      [encryptedNewPaid.encrypted, encryptedNewPaid.iv, newStatus, isPaid, invoiceId]
    );

    return this.decryptInvoice(updated.rows[0]);
  }

  /**
   * Transferir crédito de uma fatura para outra
   */
  static async transferCredit(
    fromInvoiceId: string,
    toInvoiceId: string,
    userId: string
  ): Promise<{ from: CardInvoiceWithAmounts; to: CardInvoiceWithAmounts; amount: number }> {
    // Buscar faturas
    const fromResult = await pool.query<CardInvoice>(
      `SELECT * FROM card_invoices WHERE id = $1 AND user_id = $2`,
      [fromInvoiceId, userId]
    );

    const toResult = await pool.query<CardInvoice>(
      `SELECT * FROM card_invoices WHERE id = $1 AND user_id = $2`,
      [toInvoiceId, userId]
    );

    if (fromResult.rows.length === 0) {
      throw new Error('Fatura de origem não encontrada');
    }

    if (toResult.rows.length === 0) {
      throw new Error('Fatura de destino não encontrada');
    }

    const fromInvoice = this.decryptInvoice(fromResult.rows[0]);
    const toInvoice = this.decryptInvoice(toResult.rows[0]);

    // Calcular crédito disponível (pago - total)
    if (!fromInvoice.paid_amount) {
      throw new Error('Fatura de origem não tem pagamentos');
    }

    // Para faturas abertas, calcular o total atual das transações
    let fromTotal = fromInvoice.total_amount || 0;
    if (fromInvoice.status === 'open' && fromInvoice.total_amount === null) {
      fromTotal = await this.calculateCurrentAmount(
        userId,
        fromInvoice.credit_card_id,
        fromInvoice.reference_month,
        fromInvoice.reference_year
      );
    }

    const creditAmount = fromInvoice.paid_amount - fromTotal;

    if (creditAmount <= 0) {
      throw new Error('Fatura de origem não tem crédito disponível');
    }

    // Criptografar valor transferido
    const encryptedAmount = EncryptionService.encryptAmount(creditAmount);

    // Registrar pagamento na fatura de destino
    await pool.query(
      `INSERT INTO invoice_payments (invoice_id, amount_encrypted, amount_iv, payment_date, payment_method, notes)
       VALUES ($1, $2, $3, NOW(), 'Transferência de crédito', 'Transferido da fatura ' || $4 || '/' || $5)`,
      [toInvoiceId, encryptedAmount.encrypted, encryptedAmount.iv, fromInvoice.reference_month, fromInvoice.reference_year]
    );

    // Atualizar paid_amount da fatura de destino
    let currentPaid = toInvoice.paid_amount || 0;
    const newPaidAmount = currentPaid + creditAmount;
    const encryptedNewPaid = EncryptionService.encryptAmount(newPaidAmount);

    // Calcular total da fatura de destino (se aberta)
    let toTotal = toInvoice.total_amount || 0;
    if (toInvoice.status === 'open' && toInvoice.total_amount === null) {
      toTotal = await this.calculateCurrentAmount(
        userId,
        toInvoice.credit_card_id,
        toInvoice.reference_month,
        toInvoice.reference_year
      );
    }

    // Verificar se a fatura de destino foi paga totalmente
    let newStatus: InvoiceStatus = toInvoice.status;

    if (toTotal > 0 && newPaidAmount >= toTotal) {
      newStatus = 'paid';
    }

    const isPaid = newStatus === 'paid';

    const updatedTo = await pool.query<CardInvoice>(
      `UPDATE card_invoices
       SET paid_amount_encrypted = $1,
           paid_amount_iv = $2,
           status = $3,
           paid_at = CASE WHEN $4 THEN NOW() ELSE paid_at END
       WHERE id = $5
       RETURNING *`,
      [encryptedNewPaid.encrypted, encryptedNewPaid.iv, newStatus, isPaid, toInvoiceId]
    );

    return {
      from: fromInvoice,
      to: this.decryptInvoice(updatedTo.rows[0]),
      amount: creditAmount
    };
  }

  /**
   * Listar faturas do usuário
   */
  static async listInvoices(
    userId: string,
    creditCardId?: string,
    status?: InvoiceStatus
  ): Promise<CardInvoiceWithAmounts[]> {
    let query = `SELECT * FROM card_invoices WHERE user_id = $1`;
    const params: any[] = [userId];
    let paramIndex = 2;

    if (creditCardId) {
      query += ` AND credit_card_id = $${paramIndex++}`;
      params.push(creditCardId);
    }

    if (status) {
      query += ` AND status = $${paramIndex++}`;
      params.push(status);
    }

    query += ` ORDER BY reference_year DESC, reference_month DESC`;

    const result = await pool.query<CardInvoice>(query, params);

    return result.rows.map(invoice => this.decryptInvoice(invoice));
  }

  /**
   * Buscar fatura por ID
   */
  static async getInvoice(id: string, userId: string): Promise<CardInvoiceWithAmounts | null> {
    const result = await pool.query<CardInvoice>(
      `SELECT * FROM card_invoices WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return null;
    }

    const invoice = this.decryptInvoice(result.rows[0]);
    console.log('[GET INVOICE] ID:', id, '- Mês:', invoice.reference_month, '/', invoice.reference_year);
    console.log('[GET INVOICE] Status:', invoice.status, '- Total:', invoice.total_amount, '- Pago:', invoice.paid_amount);

    return invoice;
  }

  /**
   * Helper: descriptografar valores da fatura
   */
  private static decryptInvoice(invoice: CardInvoice): CardInvoiceWithAmounts {
    return {
      ...invoice,
      total_amount: invoice.total_amount_encrypted && invoice.total_amount_iv
        ? EncryptionService.decryptAmount(invoice.total_amount_encrypted, invoice.total_amount_iv)
        : null,
      paid_amount: invoice.paid_amount_encrypted && invoice.paid_amount_iv
        ? EncryptionService.decryptAmount(invoice.paid_amount_encrypted, invoice.paid_amount_iv)
        : null
    };
  }

  /**
   * Calcular valor atual de transações da fatura (para faturas abertas)
   * Usa o período correto: (closing_day anterior + 1) até (closing_day atual)
   */
  static async calculateCurrentAmount(
    userId: string,
    creditCardId: string,
    referenceMonth: number,
    referenceYear: number
  ): Promise<number> {
    // Buscar closing_day do cartão
    const cardResult = await pool.query<any>(
      `SELECT closing_day FROM credit_cards WHERE id = $1`,
      [creditCardId]
    );

    if (cardResult.rows.length === 0) {
      return 0;
    }

    const closingDay = cardResult.rows[0].closing_day;

    // Validar mês e ano
    if (!referenceMonth || !referenceYear || isNaN(referenceMonth) || isNaN(referenceYear)) {
      return 0;
    }

    const { startDate, endDate } = this.getInvoicePeriod(referenceMonth, referenceYear, closingDay);

    // Buscar despesas (card_expense)
    const expenses = await pool.query<any>(
      `SELECT amount_encrypted, amount_iv FROM transactions
       WHERE user_id = $1
       AND credit_card_id = $2
       AND type = 'card_expense'
       AND transaction_date > $3
       AND transaction_date <= $4
       AND (parent_transaction_id IS NOT NULL OR installments = 1 OR installments IS NULL)`,
      [userId, creditCardId, startDate, endDate]
    );

    let totalExpenses = 0;
    for (const t of expenses.rows) {
      totalExpenses += EncryptionService.decryptAmount(t.amount_encrypted, t.amount_iv);
    }

    // Buscar rendas associadas ao cartão (descontos de adiantamento)
    const incomes = await pool.query<any>(
      `SELECT amount_encrypted, amount_iv FROM transactions
       WHERE user_id = $1
       AND credit_card_id = $2
       AND type IN ('fixed_income', 'variable_income')
       AND transaction_date > $3
       AND transaction_date <= $4`,
      [userId, creditCardId, startDate, endDate]
    );

    let totalIncomes = 0;
    for (const t of incomes.rows) {
      totalIncomes += EncryptionService.decryptAmount(t.amount_encrypted, t.amount_iv);
    }

    console.log('[INVOICE] calculateCurrentAmount - Fatura', referenceMonth, '/', referenceYear, 'cartão', creditCardId);
    console.log('[INVOICE] Período:', startDate.toISOString().split('T')[0], 'até', endDate.toISOString().split('T')[0]);
    console.log('[INVOICE] Despesas:', expenses.rows.length, 'transações = R$', totalExpenses);
    console.log('[INVOICE] Descontos:', incomes.rows.length, 'transações = R$', totalIncomes);
    console.log('[INVOICE] Total:', totalExpenses - totalIncomes);

    // Total = Despesas - Rendas (descontos)
    const total = totalExpenses - totalIncomes;

    // Arredondar para 2 casas decimais para evitar diferenças de centavos
    return Math.round(total * 100) / 100;
  }

  /**
   * Listar faturas com valor calculado para faturas abertas
   */
  static async listInvoicesWithCurrentAmount(
    userId: string,
    creditCardId?: string,
    status?: InvoiceStatus
  ): Promise<CardInvoiceWithAmounts[]> {
    const invoices = await this.listInvoices(userId, creditCardId, status);

    return Promise.all(invoices.map(async invoice => {
      if (invoice.status === 'open') {
        // Calcular valor atual para faturas abertas
        const currentAmount = await this.calculateCurrentAmount(
          userId,
          invoice.credit_card_id,
          invoice.reference_month,
          invoice.reference_year
        );
        return {
          ...invoice,
          current_amount: currentAmount  // Adiciona current_amount, mantém total_amount como null
        };
      }
      return invoice;
    }));
  }

  /**
   * Listar transações de uma fatura
   */
  static async getInvoiceTransactions(invoiceId: string, userId: string) {
    // Buscar a fatura para verificar propriedade e obter dados do cartão
    const invoice = await pool.query<any>(
      `SELECT id, credit_card_id, reference_month, reference_year, closing_date
       FROM card_invoices WHERE id = $1 AND user_id = $2`,
      [invoiceId, userId]
    );

    if (invoice.rows.length === 0) {
      throw new Error('Fatura não encontrada');
    }

    const invoiceData = invoice.rows[0];
    const closingDay = new Date(invoiceData.closing_date).getDate();

    // Calcular período da fatura
    const { startDate, endDate } = this.getInvoicePeriod(
      invoiceData.reference_month,
      invoiceData.reference_year,
      closingDay
    );

    // Buscar todas transações do período associadas ao cartão
    // Incluir despesas (card_expense) e rendas (descontos de adiantamento)
    const result = await pool.query<any>(
      `SELECT t.*,
              c.name as category_name, c.color as category_color,
              cc.name as credit_card_name
       FROM transactions t
       LEFT JOIN categories c ON t.category_id = c.id
       LEFT JOIN credit_cards cc ON t.credit_card_id = cc.id
       WHERE t.user_id = $1
       AND t.credit_card_id = $2
       AND t.transaction_date > $3
       AND t.transaction_date <= $4
       AND (
         (t.type = 'card_expense' AND (t.parent_transaction_id IS NOT NULL OR t.installments = 1 OR t.installments IS NULL))
         OR t.type IN ('fixed_income', 'variable_income')
       )
       ORDER BY t.transaction_date DESC, t.created_at DESC`,
      [userId, invoiceData.credit_card_id, startDate, endDate]
    );

    // Descriptografar valores e formatar
    const transactions: any[] = [];
    for (const row of result.rows) {
      transactions.push({
        ...row,
        amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv)
      });
    }

    return transactions;
  }

  /**
   * Listar pagamentos de uma fatura
   */
  static async getInvoicePayments(invoiceId: string, userId: string) {
    // Verificar se a fatura pertence ao usuário
    const invoice = await pool.query(
      `SELECT id FROM card_invoices WHERE id = $1 AND user_id = $2`,
      [invoiceId, userId]
    );

    if (invoice.rows.length === 0) {
      throw new Error('Fatura não encontrada');
    }

    const result = await pool.query<any>(
      `SELECT id, invoice_id, amount_encrypted, amount_iv, payment_date, payment_method, notes, created_at
       FROM invoice_payments
       WHERE invoice_id = $1
       ORDER BY payment_date DESC, created_at DESC`,
      [invoiceId]
    );

    return result.rows.map(row => ({
      ...row,
      amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv)
    }));
  }

  /**
   * Deletar um pagamento de fatura
   */
  static async deletePayment(paymentId: string, userId: string): Promise<void> {
    // Buscar o pagamento com a fatura para verificar propriedade
    const paymentResult = await pool.query<any>(
      `SELECT ip.id, ip.invoice_id, ip.amount_encrypted, ip.amount_iv,
              ci.user_id, ci.paid_amount_encrypted, ci.paid_amount_iv, ci.status,
              ci.total_amount_encrypted, ci.total_amount_iv
       FROM invoice_payments ip
       INNER JOIN card_invoices ci ON ip.invoice_id = ci.id
       WHERE ip.id = $1`,
      [paymentId]
    );

    if (paymentResult.rows.length === 0) {
      throw new Error('Pagamento não encontrado');
    }

    const payment = paymentResult.rows[0];

    if (payment.user_id !== userId) {
      throw new Error('Não autorizado');
    }

    // Calcular valor do pagamento
    const paymentAmount = EncryptionService.decryptAmount(payment.amount_encrypted, payment.amount_iv);

    // Atualizar paid_amount da fatura (subtrair o valor)
    let currentPaid = 0;
    if (payment.paid_amount_encrypted && payment.paid_amount_iv) {
      currentPaid = EncryptionService.decryptAmount(payment.paid_amount_encrypted, payment.paid_amount_iv);
    }

    const newPaidAmount = Math.max(0, currentPaid - paymentAmount);
    const encryptedNewPaid = EncryptionService.encryptAmount(newPaidAmount);

    // Verificar se precisa mudar o status de 'paid' para 'closed' ou 'open'
    let needsStatusUpdate = false;
    let newStatus = payment.status || 'open';

    // Se estava 'paid' e agora paid_amount < total_amount, voltar para 'closed'
    if (payment.status === 'paid') {
      const totalAmount = payment.total_amount_encrypted && payment.total_amount_iv
        ? EncryptionService.decryptAmount(payment.total_amount_encrypted, payment.total_amount_iv)
        : null;

      if (totalAmount && newPaidAmount < totalAmount) {
        newStatus = 'closed';
        needsStatusUpdate = true;
      }
    }

    // Atualizar fatura
    if (needsStatusUpdate) {
      await pool.query(
        `UPDATE card_invoices
         SET paid_amount_encrypted = $1,
             paid_amount_iv = $2,
             status = $3
         WHERE id = $4`,
        [encryptedNewPaid.encrypted, encryptedNewPaid.iv, newStatus, payment.invoice_id]
      );
    } else {
      await pool.query(
        `UPDATE card_invoices
         SET paid_amount_encrypted = $1,
             paid_amount_iv = $2
         WHERE id = $3`,
        [encryptedNewPaid.encrypted, encryptedNewPaid.iv, payment.invoice_id]
      );
    }

    // Deletar o pagamento
    await pool.query('DELETE FROM invoice_payments WHERE id = $1', [paymentId]);
  }

  /**
   * Listar todos os pagamentos de fatura do usuário com informações da fatura
   */
  static async getAllPayments(userId: string) {
    const result = await pool.query<any>(
      `SELECT ip.id, ip.invoice_id, ip.amount_encrypted, ip.amount_iv, ip.payment_date,
              ip.payment_method, ip.notes, ip.created_at,
              ci.reference_month, ci.reference_year, ci.status as invoice_status,
              cc.name as credit_card_name
       FROM invoice_payments ip
       INNER JOIN card_invoices ci ON ip.invoice_id = ci.id
       INNER JOIN credit_cards cc ON ci.credit_card_id = cc.id
       WHERE ci.user_id = $1
       ORDER BY ip.payment_date DESC, ip.created_at DESC`,
      [userId]
    );

    return result.rows.map(row => ({
      id: row.id,
      invoice_id: row.invoice_id,
      amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv),
      payment_date: row.payment_date,
      payment_method: row.payment_method,
      notes: row.notes,
      created_at: row.created_at,
      reference_month: row.reference_month,
      reference_year: row.reference_year,
      invoice_status: row.invoice_status,
      credit_card_name: row.credit_card_name
    }));
  }

  /**
   * Dados completos para revisão de fatura
   */
  static async getInvoiceReview(invoiceId: string, userId: string) {
    // Buscar fatura com dados do cartão
    const invoiceResult = await pool.query<any>(
      `SELECT ci.*, cc.name as card_name, cc.closing_day, cc.due_day
       FROM card_invoices ci
       INNER JOIN credit_cards cc ON ci.credit_card_id = cc.id
       WHERE ci.id = $1 AND ci.user_id = $2`,
      [invoiceId, userId]
    );

    if (invoiceResult.rows.length === 0) {
      throw new Error('Fatura não encontrada');
    }

    const row = invoiceResult.rows[0];
    const closingDay = row.closing_day;

    const { startDate, endDate } = this.getInvoicePeriod(
      row.reference_month, row.reference_year, closingDay
    );

    // Buscar transações do período
    const txResult = await pool.query<any>(
      `SELECT t.*,
              c.name as category_name, c.color as category_color,
              cc.name as credit_card_name
       FROM transactions t
       LEFT JOIN categories c ON t.category_id = c.id
       LEFT JOIN credit_cards cc ON t.credit_card_id = cc.id
       WHERE t.user_id = $1
       AND t.credit_card_id = $2
       AND t.transaction_date > $3
       AND t.transaction_date <= $4
       AND (
         (t.type = 'card_expense' AND (t.parent_transaction_id IS NOT NULL OR t.installments = 1 OR t.installments IS NULL))
         OR t.type IN ('fixed_income', 'variable_income')
       )
       ORDER BY t.transaction_date DESC, t.created_at DESC`,
      [userId, row.credit_card_id, startDate, endDate]
    );

    let totalExpenses = 0;
    let totalDiscounts = 0;
    const transactions: any[] = [];

    for (const t of txResult.rows) {
      const amount = EncryptionService.decryptAmount(t.amount_encrypted, t.amount_iv);
      if (t.type === 'card_expense') {
        totalExpenses += amount;
      } else {
        totalDiscounts += amount;
      }
      transactions.push({
        id: t.id,
        description: t.description,
        amount,
        transaction_date: t.transaction_date,
        category_name: t.category_name,
        category_color: t.category_color,
        installments: t.installments,
        current_installment: t.current_installment,
        parent_transaction_id: t.parent_transaction_id,
        type: t.type,
        notes: t.notes || null,
      });
    }

    const totalAmount = row.total_amount_encrypted && row.total_amount_iv
      ? EncryptionService.decryptAmount(row.total_amount_encrypted, row.total_amount_iv)
      : null;

    const paidAmount = row.paid_amount_encrypted && row.paid_amount_iv
      ? EncryptionService.decryptAmount(row.paid_amount_encrypted, row.paid_amount_iv)
      : 0;

    // Buscar pagamentos
    const paymentsResult = await pool.query<any>(
      `SELECT id, amount_encrypted, amount_iv, payment_date, payment_method, notes
       FROM invoice_payments WHERE invoice_id = $1 ORDER BY payment_date DESC`,
      [invoiceId]
    );
    const payments = paymentsResult.rows.map(p => ({
      id: p.id,
      amount: EncryptionService.decryptAmount(p.amount_encrypted, p.amount_iv),
      payment_date: p.payment_date,
      payment_method: p.payment_method,
      notes: p.notes,
    }));

    const net = Math.round((totalExpenses - totalDiscounts) * 100) / 100;

    return {
      invoice: {
        id: row.id,
        credit_card_id: row.credit_card_id,
        status: row.status,
        closing_date: row.closing_date,
        due_date: row.due_date,
        total_amount: totalAmount,
        paid_amount: Math.round(paidAmount * 100) / 100,
        reference_month: row.reference_month,
        reference_year: row.reference_year,
      },
      card: {
        name: row.card_name,
        closing_day: closingDay,
        due_day: row.due_day,
      },
      period: {
        start: startDate.toISOString().split('T')[0],
        end: endDate.toISOString().split('T')[0],
      },
      transactions,
      payments,
      summary: {
        count: transactions.length,
        totalExpenses: Math.round(totalExpenses * 100) / 100,
        totalDiscounts: Math.round(totalDiscounts * 100) / 100,
        net,
        remaining: Math.round((net - paidAmount) * 100) / 100,
      },
    };
  }
}
