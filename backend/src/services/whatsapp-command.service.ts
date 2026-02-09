/**
 * Service de processamento de comandos WhatsApp
 * Executa ações baseadas nos comandos parseados
 */

import { WhatsAppParserService, ParsedCommand } from './whatsapp-parser.service';
import { EvolutionService } from './evolution.service';
import { TransactionModel } from '../models/transaction.model';
import { CategoryModel } from '../models/category.model';
import { UserModel } from '../models/user.model';
import { CreditCardModel } from '../models/creditCard.model';
import pool from '../config/database';

export const WhatsAppCommandService = {
  /**
   * Processa uma mensagem recebida do WhatsApp
   */
  async processMessage(fromNumber: string, messageText: string): Promise<void> {
    try {
      // Verificar se é um comando
      if (!WhatsAppParserService.isCommand(messageText)) {
        return; // Ignora mensagens que não são comandos
      }

      // Buscar usuário pelo número WhatsApp
      const user = await this.findUserByWhatsApp(fromNumber);
      if (!user) {
        await EvolutionService.sendTextMessage(
          fromNumber,
          '❌ Número não cadastrado no FinControl.\n\nVincule seu número nas configurações do sistema.'
        );
        return;
      }

      // Parsear comando
      const command = WhatsAppParserService.parseCommand(messageText);

      // Executar comando
      await this.executeCommand(user.id, fromNumber, command);
    } catch (error) {
      console.error('[WhatsAppCommandService] Erro ao processar mensagem:', error);
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Erro ao processar comando. Tente novamente.'
      );
    }
  },

  /**
   * Executa um comando parseado
   */
  async executeCommand(userId: string, fromNumber: string, command: ParsedCommand): Promise<void> {
    switch (command.type) {
      case 'cartao':
        await this.handleCartaoCommand(userId, fromNumber, command);
        break;

      case 'gasto':
      case 'conta':
        await this.handleGastoCommand(userId, fromNumber, command);
        break;

      case 'receita':
      case 'extra':
        await this.handleReceitaCommand(userId, fromNumber, command);
        break;

      case 'recorrente':
        await this.handleRecurringCommand(userId, fromNumber, command);
        break;

      case 'assinatura':
        await this.handleAssinaturaCommand(userId, fromNumber, command);
        break;

      case 'adiantar':
        await this.handleAdvanceCommand(userId, fromNumber, command);
        break;

      case 'saldo':
        await this.handleSaldoCommand(userId, fromNumber, command);
        break;

      case 'fatura':
        await this.handleFaturaCommand(userId, fromNumber);
        break;

      case 'cartoes':
        await this.handleCartoesCommand(userId, fromNumber);
        break;

      case 'parcelas':
        await this.handleParcelasCommand(userId, fromNumber);
        break;

      case 'caixinhas':
        await this.handleCaixinhasCommand(userId, fromNumber);
        break;

      case 'perfil':
        await this.handlePerfilCommand(userId, fromNumber);
        break;

      case 'ajuda':
        await EvolutionService.sendTextMessage(
          fromNumber,
          WhatsAppParserService.getHelpMessage()
        );
        break;

      default:
        await EvolutionService.sendTextMessage(
          fromNumber,
          '❌ Comando não reconhecido.\n\nEnvie #ajuda para ver os comandos disponíveis.'
        );
    }
  },

  /**
   * Handler: #cartao VALOR DESCRIÇÃO [PARCELAS] [@ALIAS]
   */
  async handleCartaoCommand(userId: string, fromNumber: string, command: ParsedCommand): Promise<void> {
    if (!command.amount || !command.description) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Formato inválido.\n\nUse: #cartao 150 restaurante\nou: #cartao 500 eletro 3x @nubank'
      );
      return;
    }

    // Buscar cartão
    let creditCard;
    if (command.cardAlias) {
      // Buscar por alias
      creditCard = await this.findCardByAlias(userId, command.cardAlias);
      if (!creditCard) {
        await EvolutionService.sendTextMessage(
          fromNumber,
          `❌ Cartão "@${command.cardAlias}" não encontrado.\n\nEnvie #cartoes para ver seus cartões.`
        );
        return;
      }
    } else {
      // Buscar cartão padrão (primeiro ativo)
      const cards = await CreditCardModel.findByUserId(userId, true);
      if (cards.length === 0) {
        await EvolutionService.sendTextMessage(
          fromNumber,
          '❌ Você não tem cartões cadastrados.\n\nCadastre um cartão no sistema.'
        );
        return;
      }
      creditCard = cards[0];
    }

    // Auto-categorização via keywords
    let categoryId: string | undefined;
    let categoryName: string | undefined;
    const matchedCategory = await CategoryModel.findByKeyword(userId, command.description);
    if (matchedCategory) {
      categoryId = matchedCategory.id;
      categoryName = matchedCategory.name;
    }

    // Criar transação (usar TransactionService para parcelamento funcionar)
    const { TransactionService } = await import('./transaction.service');
    const result = await TransactionService.createTransaction(userId, {
      type: 'card_expense',
      description: command.description,
      amount: command.amount,
      credit_card_id: creditCard.id,
      transaction_date: new Date(),
      installments: command.installments || 1,
      category_id: categoryId
    });

    // Normalizar para sempre ter um array (para simplificar)
    const transactions = Array.isArray(result) ? result : [result];
    const transaction = transactions[0];

    // Mensagem de confirmação
    let message = `✅ Registrado!\n\n`;
    message += `💳 *${creditCard.name}*\n`;
    message += `💰 R$ ${command.amount.toFixed(2)}`;

    if (command.installments && command.installments > 1) {
      const installmentValue = command.amount / command.installments;
      message += ` (${command.installments}x de R$ ${installmentValue.toFixed(2)})`;
    }

    message += `\n📝 ${command.description}`;
    if (categoryName) {
      message += `\n🏷️ ${categoryName}`;
    }

    await EvolutionService.sendTextMessage(fromNumber, message);
  },

  /**
   * Handler: #gasto VALOR DESCRIÇÃO
   */
  async handleGastoCommand(userId: string, fromNumber: string, command: ParsedCommand): Promise<void> {
    if (!command.amount || !command.description) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Formato inválido.\n\nUse: #gasto 50 uber'
      );
      return;
    }

    // Auto-categorização via keywords
    let categoryId: string | undefined;
    let categoryName: string | undefined;
    const matchedCategory = await CategoryModel.findByKeyword(userId, command.description);
    if (matchedCategory) {
      categoryId = matchedCategory.id;
      categoryName = matchedCategory.name;
    }

    // Criar transação avulsa
    await TransactionModel.create(userId, {
      type: 'one_time_bill',
      description: command.description,
      amount: command.amount,
      transaction_date: new Date(),
      category_id: categoryId
    });

    let message = `✅ Gasto registrado!\n\n💰 R$ ${command.amount.toFixed(2)}\n📝 ${command.description}`;
    if (categoryName) {
      message += `\n🏷️ ${categoryName}`;
    }
    await EvolutionService.sendTextMessage(fromNumber, message);
  },

  /**
   * Handler: #receita ou #extra VALOR DESCRIÇÃO
   */
  async handleReceitaCommand(userId: string, fromNumber: string, command: ParsedCommand): Promise<void> {
    if (!command.amount || !command.description) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Formato inválido.\n\nUse: #receita 3000 salario'
      );
      return;
    }

    const type = command.type === 'extra' ? 'variable_income' : 'fixed_income';

    await TransactionModel.create(userId, {
      type,
      description: command.description,
      amount: command.amount,
      transaction_date: new Date()
    });

    const emoji = command.type === 'extra' ? '💸' : '💰';
    const message = `✅ Receita registrada!\n\n${emoji} R$ ${command.amount.toFixed(2)}\n📝 ${command.description}`;
    await EvolutionService.sendTextMessage(fromNumber, message);
  },

  /**
   * Handler: #saldo ou #saldo N
   * monthOffset: 0 = mês atual, 1 = próximo mês, 2 = daqui a 2 meses, etc
   * Para mês anterior, precisamos de um tratamento especial
   */
  async handleSaldoCommand(userId: string, fromNumber: string, command: ParsedCommand): Promise<void> {
    const monthOffset = command.monthOffset ?? 0;

    if (monthOffset === 0) {
      // Mês atual - usar dashboard
      const { DashboardService } = await import('./dashboard.service');
      const dashboard = await DashboardService.getDashboard(userId);

      // Saldo do mês = Renda Esperada - Despesas
      const saldoDoMes = dashboard.currentMonth.expectedIncome - dashboard.currentMonth.totalExpenses;

      // Saldo Acumulado vem do dashboard
      const saldoAcumulado = dashboard.currentMonth.balance;

      // Calcular qual mês o dashboard está mostrando (mesma lógica do dashboard)
      const now = new Date();
      const closingDayResult = await pool.query(
        `SELECT MIN(closing_day) as min_closing_day FROM credit_cards WHERE user_id = $1 AND is_active = true`,
        [userId]
      );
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

      const targetDate = new Date(targetYear, targetMonth - 1, 1);
      const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(targetDate);

      let message = `📊 *${monthName}*\n\n`;
      message += `💰 Renda Esperada: R$ ${dashboard.currentMonth.expectedIncome.toFixed(2)}\n`;
      message += `✅ Recebido: R$ ${dashboard.currentMonth.receivedIncome.toFixed(2)}\n`;
      message += `💸 Despesas: R$ ${dashboard.currentMonth.totalExpenses.toFixed(2)}\n\n`;
      message += `💵 Saldo do Mês: R$ ${saldoDoMes.toFixed(2)}\n`;
      message += `💰 *Saldo Acumulado: R$ ${saldoAcumulado.toFixed(2)}*`;

      await EvolutionService.sendTextMessage(fromNumber, message);
    } else if (monthOffset < 0) {
      // Mês anterior ao dashboard (quando monthOffset é negativo)
      const now = new Date();
      const closingDayResult = await pool.query(
        `SELECT MIN(closing_day) as min_closing_day FROM credit_cards WHERE user_id = $1 AND is_active = true`,
        [userId]
      );
      const fechamentoDia = closingDayResult.rows[0]?.min_closing_day || 1;

      // Calcular qual mês o dashboard está mostrando
      let dashboardMonth = now.getMonth() + 1;
      let dashboardYear = now.getFullYear();

      if (now.getDate() > fechamentoDia) {
        dashboardMonth++;
        if (dashboardMonth > 12) {
          dashboardMonth = 1;
          dashboardYear++;
        }
      }

      // Mês anterior ao dashboard
      let targetMonth = dashboardMonth + monthOffset; // monthOffset é negativo
      let targetYear = dashboardYear;

      while (targetMonth < 1) {
        targetMonth += 12;
        targetYear--;
      }

      const targetDate = new Date(targetYear, targetMonth - 1, 1);
      const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(targetDate);

      // Buscar receitas do mês
      const income = await pool.query(
        `SELECT SUM(amount_encrypted::numeric) as total
         FROM transactions
         WHERE user_id = $1
         AND EXTRACT(MONTH FROM transaction_date) = $2
         AND EXTRACT(YEAR FROM transaction_date) = $3
         AND type = 'income'`,
        [userId, targetMonth, targetYear]
      );

      // Buscar despesas do mês
      const expenses = await pool.query(
        `SELECT SUM(amount_encrypted::numeric) as total
         FROM transactions
         WHERE user_id = $1
         AND EXTRACT(MONTH FROM transaction_date) = $2
         AND EXTRACT(YEAR FROM transaction_date) = $3
         AND type IN ('card_expense', 'recurring_bill', 'one_time_bill')`,
        [userId, targetMonth, targetYear]
      );

      const renda = parseFloat(income.rows[0]?.total || '0');
      const despesas = parseFloat(expenses.rows[0]?.total || '0');
      const saldoDoMes = renda - despesas;

      let message = `📊 *${monthName}* (Mês encerrado)\n\n`;
      message += `💰 Receita: R$ ${renda.toFixed(2)}\n`;
      message += `💸 Despesas: R$ ${despesas.toFixed(2)}\n`;
      message += `\n💵 *Saldo do Mês: R$ ${saldoDoMes.toFixed(2)}*`;

      await EvolutionService.sendTextMessage(fromNumber, message);
    } else {
      // Meses futuros - calcular projeção
      const now = new Date();
      const targetDate = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
      const month = targetDate.getMonth() + 1;
      const year = targetDate.getFullYear();

      // Buscar receitas recorrentes do mês
      const recurringIncome = await pool.query(
        `SELECT SUM(amount_encrypted::numeric) as total
         FROM recurring_incomes
         WHERE user_id = $1 AND is_active = true`,
        [userId]
      );

      // Buscar despesas do mês (transações + faturas)
      const expenses = await pool.query(
        `SELECT SUM(
           CASE
             WHEN amount_encrypted IS NOT NULL
             THEN amount_encrypted::numeric
             ELSE 0
           END
         ) as total
         FROM transactions
         WHERE user_id = $1
         AND EXTRACT(MONTH FROM transaction_date) = $2
         AND EXTRACT(YEAR FROM transaction_date) = $3
         AND type IN ('card_expense', 'recurring_bill', 'one_time_bill')`,
        [userId, month, year]
      );

      const rendaEsperada = parseFloat(recurringIncome.rows[0]?.total || '0');
      const despesas = parseFloat(expenses.rows[0]?.total || '0');
      const saldoDoMes = rendaEsperada - despesas;

      const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(targetDate);

      let message = `📊 *${monthName}* (Projeção)\n\n`;
      message += `💰 Renda Esperada: R$ ${rendaEsperada.toFixed(2)}\n`;
      message += `💸 Despesas: R$ ${despesas.toFixed(2)}\n`;
      message += `\n💵 *Saldo do Mês: R$ ${saldoDoMes.toFixed(2)}*`;

      await EvolutionService.sendTextMessage(fromNumber, message);
    }
  },

  /**
   * Handler: #fatura
   * Mostra faturas do mês atual e do mês anterior (igual dashboard)
   */
  async handleFaturaCommand(userId: string, fromNumber: string): Promise<void> {
    const { DashboardService } = await import('./dashboard.service');
    const dashboard = await DashboardService.getDashboard(userId);

    if (dashboard.creditCards.length === 0) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '📋 Você não tem cartões cadastrados.'
      );
      return;
    }

    // Buscar dia de fechamento para calcular quais meses mostrar
    const closingDayResult = await pool.query(
      `SELECT MIN(closing_day) as min_closing_day FROM credit_cards WHERE user_id = $1 AND is_active = true`,
      [userId]
    );
    const fechamentoDia = closingDayResult.rows[0]?.min_closing_day || 1;
    const now = new Date();

    // Calcular mês anterior (fechado)
    let previousMonth = now.getMonth() + 1;
    let previousYear = now.getFullYear();

    // Calcular mês atual (aberto/ dashboard)
    let currentMonth = now.getMonth() + 1;
    let currentYear = now.getFullYear();

    if (now.getDate() > fechamentoDia) {
      // Já passou o fechamento, mês anterior é o que fechou agora
      // Mês atual é o próximo
      currentMonth++;
      if (currentMonth > 12) {
        currentMonth = 1;
        currentYear++;
      }
    } else {
      // Ainda não passou o fechamento
      // Mês anterior é o mês passado
      previousMonth--;
      if (previousMonth < 1) {
        previousMonth = 12;
        previousYear--;
      }
    }

    const previousMonthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(
      new Date(previousYear, previousMonth - 1, 1)
    );
    const currentMonthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(
      new Date(currentYear, currentMonth - 1, 1)
    );

    let message = `💳 *Faturas*\n\n`;

    // Fatura anterior (fechada)
    let hasPrevious = false;
    let previousTotal = 0;
    for (const card of dashboard.creditCards) {
      const invoice = card.invoices.find(
        inv => inv.month === previousMonth && inv.year === previousYear
      );
      if (invoice && invoice.status === 'closed') {
        hasPrevious = true;
        previousTotal += invoice.amount;
      }
    }

    if (hasPrevious) {
      message += `📅 ${previousMonthName} (Fechada)\n`;
      for (const card of dashboard.creditCards) {
        const invoice = card.invoices.find(
          inv => inv.month === previousMonth && inv.year === previousYear
        );
        if (invoice && invoice.status === 'closed') {
          message += `• ${card.name}: R$ ${invoice.amount.toFixed(2)}`;
          message += `\n`;
        }
      }
      message += `Total: R$ ${previousTotal.toFixed(2)}\n\n`;
    }

    // Fatura atual (aberta)
    let hasCurrent = false;
    let currentTotal = 0;
    for (const card of dashboard.creditCards) {
      const invoice = card.invoices.find(
        inv => inv.month === currentMonth && inv.year === currentYear
      );
      if (invoice && invoice.status === 'open') {
        hasCurrent = true;
        currentTotal += invoice.amount;
      }
    }

    if (hasCurrent) {
      message += `📅 ${currentMonthName} (Aberta)\n`;
      for (const card of dashboard.creditCards) {
        const invoice = card.invoices.find(
          inv => inv.month === currentMonth && inv.year === currentYear
        );
        if (invoice && invoice.status === 'open') {
          message += `• ${card.name}: R$ ${invoice.amount.toFixed(2)}`;
          message += ` (Venc: ${new Date(invoice.dueDate).toLocaleDateString('pt-BR')})\n`;
        }
      }
      message += `Total: R$ ${currentTotal.toFixed(2)}\n\n`;
    }

    if (!hasPrevious && !hasCurrent) {
      message += 'Nenhuma fatura encontrada.';
    }

    await EvolutionService.sendTextMessage(fromNumber, message);
  },

  /**
   * Handler: #cartoes
   */
  async handleCartoesCommand(userId: string, fromNumber: string): Promise<void> {
    const cards = await CreditCardModel.findByUserId(userId);

    if (cards.length === 0) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '📋 Você não tem cartões cadastrados.'
      );
      return;
    }

    let message = `💳 *Seus Cartões*\n\n`;

    for (const card of cards) {
      message += `• ${card.name}`;
      if (card.whatsapp_alias) {
        message += ` → @${card.whatsapp_alias}`;
      }
      message += `\n`;
    }

    message += `\n_Use: #cartao 150 ifood @alias_`;

    await EvolutionService.sendTextMessage(fromNumber, message);
  },

  /**
   * Handler: #parcelas
   * Lista transações parceladas com códigos simples para adiantar
   */
  async handleParcelasCommand(userId: string, fromNumber: string): Promise<void> {
    // Buscar transações parceladas ativas
    const result = await pool.query(
      `SELECT
         t.id,
         t.description,
         t.amount_encrypted,
         t.amount_iv,
         t.current_installment,
         t.installments,
         t.parent_transaction_id,
         cc.name as card_name
       FROM transactions t
       JOIN credit_cards cc ON t.credit_card_id = cc.id
       WHERE t.user_id = $1
       AND t.installments > 1
       AND t.type = 'card_expense'
       ORDER BY t.created_at DESC
       LIMIT 20`,
      [userId]
    );

    if (result.rows.length === 0) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '📦 Você não tem transações parceladas.\n\nUse #cartao 500 geladeira 3x para criar uma.'
      );
      return;
    }

    // Agrupar por parent_transaction_id
    const grouped = new Map<string, any[]>();
    for (const row of result.rows) {
      if (!grouped.has(row.parent_transaction_id)) {
        grouped.set(row.parent_transaction_id, []);
      }
      grouped.get(row.parent_transaction_id)!.push(row);
    }

    // Usar uma referência simples (1, 2, 3...) em vez de UUIDs
    let message = `📦 *Transações Parceladas*\n\n`;

    let index = 1;
    for (const [parentId, transactions] of grouped.entries()) {
      const first = transactions[0];
      const cardName = first.card_name || 'Cartão';

      // Descriptografar valor
      let amount = 0;
      if (first.amount_encrypted) {
        const { EncryptionService } = await import('./encryption.service');
        amount = EncryptionService.decryptAmount(
          first.amount_encrypted,
          first.amount_iv || ''
        );
      }

      message += `${index}. *${first.description}*\n`;
      message += `💰 R$ ${amount.toFixed(2)} × ${first.installments}x\n`;
      message += `💳 ${cardName}\n`;
      message += `📦 Parcela atual: ${first.current_installment}/${first.installments}\n`;
      message += `_Use: #adiantar ${index} 2 3 (adiantar parcelas 2 e 3)_\n\n`;
      index++;
    }

    message += `📝 Para adiantar: #adiantar CÓDIGO PARCELAS\n`;
    message += `Ex: #adiantar 1 2 3 (adianta parcelas 2, 3 e 4 da transação 1)`;

    await EvolutionService.sendTextMessage(fromNumber, message);
  },

  /**
   * Handler: #perfil
   */
  async handlePerfilCommand(userId: string, fromNumber: string): Promise<void> {
    const result = await pool.query(
      'SELECT name, email, whatsapp_number FROM users WHERE id = $1',
      [userId]
    );

    if (!result.rows[0]) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Usuário não encontrado.'
      );
      return;
    }

    const user = result.rows[0];

    let message = `👤 *Perfil FinControl*\n\n`;
    message += `📧 ${user.name}\n`;
    message += `📱 ${user.whatsapp_number}\n`;
    message += `✅ Conta vinculada e verificada`;

    await EvolutionService.sendTextMessage(fromNumber, message);
  },

  /**
   * Handler: #recorrente VALOR DESCRIÇÃO [DIA] [DATA_FIM]
   * Cria uma renda recorrente
   */
  async handleRecurringCommand(userId: string, fromNumber: string, command: ParsedCommand): Promise<void> {
    if (!command.amount || !command.description) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Formato inválido.\n\nUse: #recorrente 3000 salario 5\nou: #recorrente 3000 salario 5 31/12/2025'
      );
      return;
    }

    try {
      // Criar renda recorrente
      const result = await pool.query(
        `INSERT INTO recurring_incomes (user_id, description, amount_encrypted, day_of_month, end_date)
         VALUES ($1, $2, NULL, $3, $4)
         RETURNING id`,
        [userId, command.description, command.dayOfMonth || 1, command.endDate || null]
      );

      const recurringIncomeId = result.rows[0].id;

      // Encriptar o valor separadamente
      const { EncryptionService } = await import('./encryption.service');
      const encrypted = EncryptionService.encryptAmount(command.amount);

      await pool.query(
        'UPDATE recurring_incomes SET amount_encrypted = $1, amount_iv = $2 WHERE id = $3',
        [encrypted.encrypted, encrypted.iv, recurringIncomeId]
      );

      const dayText = command.dayOfMonth ? `dia ${command.dayOfMonth}` : 'dia 1';
      const endText = command.endDate ? ` até ${new Date(command.endDate).toLocaleDateString('pt-BR')}` : '';

      const message = `✅ *Renda Recorrente Criada!*\n\n💰 R$ ${command.amount.toFixed(2)}\n📝 ${command.description}\n📅 Todo ${dayText}${endText}`;

      await EvolutionService.sendTextMessage(fromNumber, message);
    } catch (error) {
      console.error('[WhatsAppCommandService] Erro ao criar renda recorrente:', error);
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Erro ao criar renda recorrente. Tente novamente.'
      );
    }
  },

  /**
   * Handler: #assinatura VALOR DESCRIÇÃO [DIA] [@CARTAO]
   * Cria uma assinatura de cartão de crédito
   */
  async handleAssinaturaCommand(userId: string, fromNumber: string, command: ParsedCommand): Promise<void> {
    if (!command.amount || !command.description) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Formato inválido.\n\nUse: #assinatura 55,90 netflix 10\nou: #assinatura 29,90 spotify 15 @nubank'
      );
      return;
    }

    try {
      // Buscar cartão
      let creditCard;
      let cardName = 'cartão padrão';

      if (command.cardAlias) {
        // Buscar por alias
        creditCard = await this.findCardByAlias(userId, command.cardAlias);
        if (!creditCard) {
          await EvolutionService.sendTextMessage(
            fromNumber,
            `❌ Cartão "@${command.cardAlias}" não encontrado.\n\nEnvie #cartoes para ver seus cartões.`
          );
          return;
        }
        cardName = creditCard.name || `@${command.cardAlias}`;
      } else {
        // Buscar cartão padrão (primeiro ativo)
        const cards = await CreditCardModel.findByUserId(userId, true);
        if (cards.length === 0) {
          await EvolutionService.sendTextMessage(
            fromNumber,
            '❌ Você não tem cartões cadastrados.\n\nCadastre um cartão no sistema ou use @ALIAS para especificar um cartão.'
          );
          return;
        }
        creditCard = cards[0];
        cardName = creditCard.name || 'cartão padrão';
      }

      // Criar despesa recorrente vinculada ao cartão
      const { RecurringExpenseService } = await import('./recurring-expense.service');
      const result = await RecurringExpenseService.createRecurringExpense(userId, {
        description: command.description,
        amount: command.amount,
        credit_card_id: creditCard.id,
        day_of_month: command.dayOfMonth || 1,
        day_type: 'fixed'
      });

      const dayText = command.dayOfMonth ? `dia ${command.dayOfMonth}` : 'dia 1';

      const message = `✅ *Assinatura de Cartão Criada!*\n\n💰 R$ ${command.amount.toFixed(2)}/mês\n📝 ${command.description}\n💳 ${cardName}\n📅 Cobrado todo ${dayText}`;

      await EvolutionService.sendTextMessage(fromNumber, message);
    } catch (error) {
      console.error('[WhatsAppCommandService] Erro ao criar assinatura:', error);
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Erro ao criar assinatura. Tente novamente.'
      );
    }
  },

  /**
   * Handler: #adiantar CÓDIGO [PARCELAS]
   * Adianta parcelas de uma transação usando código numérico simples
   */
  async handleAdvanceCommand(userId: string, fromNumber: string, command: ParsedCommand): Promise<void> {
    if (!command.transactionId) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Formato inválido.\n\nUse: #adiantar CÓDIGO 1 2 3\n\nUse #parcelas para ver os códigos disponíveis.'
      );
      return;
    }

    if (!command.advanceInstallments || command.advanceInstallments.length === 0) {
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Você precisa especificar quais parcelas adiantar.\n\nUse: #adiantar CÓDIGO 1 2 3'
      );
      return;
    }

    try {
      // O código numérico do usuário (1, 2, 3...) precisa ser convertido para o transaction_id
      // Buscar todas as transações parceladas do usuário
      const result = await pool.query(
        `SELECT DISTINCT ON (t.parent_transaction_id)
         t.parent_transaction_id,
         t.id,
         t.description,
         t.current_installment,
         t.installments
       FROM transactions t
       WHERE t.user_id = $1
       AND t.installments > 1
       AND t.type = 'card_expense'
       ORDER BY t.parent_transaction_id, t.created_at DESC
       LIMIT 20`,
        [userId]
      );

      if (result.rows.length === 0) {
        await EvolutionService.sendTextMessage(
          fromNumber,
          '❌ Nenhuma transação parcelada encontrada.\n\nUse #cartao 500 geladeira 3x para criar uma.'
        );
        return;
      }

      // Converter código numérico para transaction_id
      const numericCode = parseInt(command.transactionId);
      if (isNaN(numericCode) || numericCode < 1 || numericCode > result.rows.length) {
        await EvolutionService.sendTextMessage(
          fromNumber,
          `❌ Código inválido. Use um código entre 1 e ${result.rows.length}.\n\nEnvie #parcelas para ver a lista.`
        );
        return;
      }

      const transaction = result.rows[numericCode - 1]; // -1 porque é 0-indexed

      // Verificar se as parcelas a adiantar são válidas
      const totalInstallments = transaction.installments;
      const currentInstallment = transaction.current_installment;

      for (const installment of command.advanceInstallments) {
        if (installment <= currentInstallment || installment > totalInstallments) {
          await EvolutionService.sendTextMessage(
            fromNumber,
            `❌ Parcela ${installment} inválida. Parcelas disponíveis: ${currentInstallment + 1} a ${totalInstallments}.`
          );
          return;
        }
      }

      // Adiantar as parcelas usando o serviço existente
      const { TransactionService } = await import('./transaction.service');
      await TransactionService.advanceInstallments(
        transaction.id,
        userId,
        command.advanceInstallments
      );

      const message = `✅ *Parcelas Adiantadas!*\n\n📦 ${transaction.description}\n🔢 Parcelas: ${command.advanceInstallments.join(', ')}\n\nAs parcelas foram movidas para o mês atual.`;

      await EvolutionService.sendTextMessage(fromNumber, message);
    } catch (error: any) {
      console.error('[WhatsAppCommandService] Erro ao adiantar parcelas:', error);
      await EvolutionService.sendTextMessage(
        fromNumber,
        `❌ Erro ao adiantar parcelas: ${error.message || 'Tente novamente.'}`
      );
    }
  },

  /**
   * Handler: #caixinhas
   * Mostra as caixinhas de poupança do usuário
   */
  async handleCaixinhasCommand(userId: string, fromNumber: string): Promise<void> {
    try {
      const { SavingsService } = await import('./savings.service');
      const boxes = await SavingsService.listBoxes(userId);

      if (boxes.length === 0) {
        await EvolutionService.sendTextMessage(
          fromNumber,
          '📦 Você não tem caixinhas criadas.\n\nCrie uma no sistema em Caixinhas.'
        );
        return;
      }

      let message = `📦 *Suas Caixinhas*\n\n`;
      let totalGeral = 0;

      for (const box of boxes) {
        const balance = box.balance || 0;
        totalGeral += balance;

        const emoji = box.is_default ? '🏦' : box.type === 'goal' ? '🎯' : '💰';
        message += `${emoji} *${box.name}*\n`;
        message += `   Saldo: R$ ${balance.toFixed(2)}`;

        if (box.type === 'goal' && box.target_amount && box.target_amount > 0) {
          const progress = Math.min(100, (balance / box.target_amount) * 100);
          message += ` / R$ ${box.target_amount.toFixed(2)} (${progress.toFixed(0)}%)`;
        }

        message += `\n\n`;
      }

      message += `💵 *Total: R$ ${totalGeral.toFixed(2)}*`;

      await EvolutionService.sendTextMessage(fromNumber, message);
    } catch (error) {
      console.error('[WhatsAppCommandService] Erro ao buscar caixinhas:', error);
      await EvolutionService.sendTextMessage(
        fromNumber,
        '❌ Erro ao buscar caixinhas. Tente novamente.'
      );
    }
  },

  /**
   * Helpers
   */
  async findUserByWhatsApp(whatsappNumber: string): Promise<{ id: string } | null> {
    // Remove @s.whatsapp.net se presente
    const cleanNumber = whatsappNumber.replace('@s.whatsapp.net', '');

    const result = await pool.query(
      'SELECT id FROM users WHERE whatsapp_number = $1',
      [cleanNumber]
    );

    return result.rows[0] || null;
  },

  async findCardByAlias(userId: string, alias: string) {
    const result = await pool.query(
      'SELECT * FROM credit_cards WHERE user_id = $1 AND LOWER(whatsapp_alias) = LOWER($2) AND is_active = true',
      [userId, alias]
    );

    return result.rows[0] || null;
  },

  calculateTotalInvoices(creditCards: any[]): string {
    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();

    let total = 0;

    for (const card of creditCards) {
      const currentInvoice = card.invoices.find(
        (inv: any) => inv.month === month && inv.year === year
      );
      if (currentInvoice) {
        total += currentInvoice.amount;
      }
    }

    return total.toFixed(2);
  }
};
