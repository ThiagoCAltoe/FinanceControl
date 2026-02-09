/**
 * Parser de comandos WhatsApp
 * Processa mensagens que começam com # e extrai informações
 */

export interface ParsedCommand {
  type: 'cartao' | 'gasto' | 'receita' | 'extra' | 'recorrente' | 'conta' | 'assinatura' | 'adiantar' | 'parcelas' | 'saldo' | 'fatura' | 'cartoes' | 'caixinhas' | 'perfil' | 'ajuda' | 'unknown';
  amount?: number;
  description?: string;
  cardAlias?: string;
  installments?: number;
  monthOffset?: number; // Para #saldo 0, 1, 2, etc
  dayOfMonth?: number; // Para #recorrente e #assinatura
  endDate?: string; // Para #recorrente com data de término
  transactionId?: string; // Para #adiantar
  advanceInstallments?: number[]; // Para #adiantar
}

export const WhatsAppParserService = {
  /**
   * Verifica se a mensagem é um comando válido (começa com #)
   */
  isCommand(message: string): boolean {
    return message.trim().startsWith('#');
  },

  /**
   * Parseia um comando WhatsApp
   * Exemplos:
   * #cartao 150 restaurante
   * #cartao 500 eletro 3x
   * #cartao 150 restaurante @nubank
   * #gasto 50 uber
   * #receita 3000 salario
   * #saldo
   * #fatura
   * #cartoes
   */
  parseCommand(message: string): ParsedCommand {
    // Remove o # e espaços extras
    const cleanMessage = message.trim().substring(1).trim().toLowerCase();

    // Divide em partes
    const parts = cleanMessage.split(/\s+/);

    if (parts.length === 0) {
      return { type: 'unknown' };
    }

    const command = parts[0];

    // Comandos sem parâmetros
    if (command === 'saldo') {
      // #saldo = mês atual
      // #saldo 0 = mês anterior
      // #saldo 1 = próximo mês
      // #saldo 2 = daqui a 2 meses
      if (parts.length === 1) {
        // Sem parâmetro = mês atual
        return { type: 'saldo', monthOffset: 0 };
      }

      const num = parseInt(parts[1]);
      if (isNaN(num)) {
        return { type: 'saldo', monthOffset: 0 };
      }

      // Se for 0, transforma em -1 (mês anterior)
      // Se for >= 1, usa o valor normalmente (1 = próximo mês, 2 = daqui a 2 meses)
      const monthOffset = num === 0 ? -1 : num;

      return {
        type: 'saldo',
        monthOffset
      };
    }

    if (command === 'fatura') {
      return { type: 'fatura' };
    }

    if (command === 'cartoes') {
      return { type: 'cartoes' };
    }

    if (command === 'caixinhas' || command === 'caixinha') {
      return { type: 'caixinhas' };
    }

    if (command === 'perfil') {
      return { type: 'perfil' };
    }

    if (command === 'ajuda') {
      return { type: 'ajuda' };
    }

    // Comando #parcelas - listar transações parceladas
    if (command === 'parcelas') {
      return { type: 'parcelas' };
    }

    // Comando #recorrente - criar renda recorrente
    // Formato: #recorrente VALOR DESCRIÇÃO [DIA] [DATA_FIM]
    // Ex: #recorrente 3000 salario 5 (dia 5 de cada mês)
    // Ex: #recorrente 3000 salario 5 31/12/2025 (com data de término)
    if (command === 'recorrente') {
      return this.parseRecurringCommand(parts.slice(1));
    }

    // Comando #conta - conta avulsa (despesa pontual)
    // Formato: #conta VALOR DESCRIÇÃO
    // Ex: #conta 500 conserto
    if (command === 'conta') {
      return this.parseTransactionCommand('gasto', parts.slice(1));
    }

    // Comando #assinatura - assinatura de cartão de crédito
    // Formato: #assinatura VALOR DESCRIÇÃO [DIA] [@CARTAO]
    // Ex: #assinatura 55,90 netflix 10 (dia 10, cartão padrão)
    // Ex: #assinatura 29,90 spotify 15 @nubank (dia 15, cartão nubank)
    if (command === 'assinatura') {
      return this.parseSubscriptionCommand(parts.slice(1));
    }

    // Comando #adiantar - adiantar parcelas de uma transação
    // Formato: #adiantar ID_PARCELA [PARCELAS]
    // Ex: #adiantar abc123 1 2 3 (adiantar parcelas 1, 2, 3)
    if (command === 'adiantar') {
      return this.parseAdvanceCommand(parts.slice(1));
    }

    // Comandos com parâmetros
    if (command === 'cartao' || command === 'gasto' || command === 'receita' || command === 'extra') {
      return this.parseTransactionCommand(command as any, parts.slice(1));
    }

    return { type: 'unknown' };
  },

  /**
   * Parseia comandos de transação (cartao, gasto, receita, extra)
   * Formato: #comando VALOR DESCRIÇÃO [PARCELAS] [@CARTAO]
   * Exemplos:
   * - #cartao 150 restaurante
   * - #cartao 500 eletro 3x @nubank
   * - #gasto 50 uber
   */
  parseTransactionCommand(
    type: 'cartao' | 'gasto' | 'receita' | 'extra',
    parts: string[]
  ): ParsedCommand {
    if (parts.length < 2) {
      return { type: 'unknown' };
    }

    // Primeira parte é o valor
    const amountStr = parts[0].replace(',', '.');
    const amount = parseFloat(amountStr);

    if (isNaN(amount) || amount <= 0) {
      return { type: 'unknown' };
    }

    // Separar descrição, parcelas e alias do cartão
    let description = '';
    let installments = 1;
    let cardAlias: string | undefined;

    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];

      // Verifica se é alias do cartão (@nubank)
      if (part.startsWith('@')) {
        cardAlias = part.substring(1);
        continue;
      }

      // Verifica se é parcelamento (3x, 10x, etc)
      const installmentMatch = part.match(/^(\d+)x$/i);
      if (installmentMatch) {
        installments = parseInt(installmentMatch[1]);
        continue;
      }

      // Caso contrário, é parte da descrição
      if (description) {
        description += ' ';
      }
      description += part;
    }

    if (!description) {
      return { type: 'unknown' };
    }

    return {
      type,
      amount,
      description,
      cardAlias,
      installments: installments > 1 ? installments : undefined
    };
  },

  /**
   * Parseia comando de renda recorrente
   * Formato: #recorrente VALOR DESCRIÇÃO [DIA] [DATA_FIM]
   * Exemplos:
   * - #recorrente 3000 salario (dia 1 por padrão)
   * - #recorrente 3000 salario 5 (dia 5 de cada mês)
   * - #recorrente 3000 salario 5 31/12/2025 (com data de término)
   */
  parseRecurringCommand(parts: string[]): ParsedCommand {
    if (parts.length < 2) {
      return { type: 'unknown' };
    }

    // Primeira parte é o valor
    const amountStr = parts[0].replace(',', '.');
    const amount = parseFloat(amountStr);

    if (isNaN(amount) || amount <= 0) {
      return { type: 'unknown' };
    }

    // Segunda parte é o início da descrição
    let description = '';
    let dayOfMonth = 1; // Padrão: dia 1
    let endDate: string | undefined;

    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];

      // Verifica se é um número (dia do mês)
      const dayMatch = part.match(/^(\d+)$/);
      if (dayMatch && parseInt(dayMatch[1]) >= 1 && parseInt(dayMatch[1]) <= 31) {
        dayOfMonth = parseInt(dayMatch[1]);
        continue;
      }

      // Verifica se é data no formato DD/MM/YYYY
      const dateMatch = part.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (dateMatch) {
        endDate = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`; // YYYY-MM-DD
        continue;
      }

      // Caso contrário, é parte da descrição
      if (description) {
        description += ' ';
      }
      description += part;
    }

    if (!description) {
      return { type: 'unknown' };
    }

    return {
      type: 'recorrente',
      amount,
      description,
      dayOfMonth,
      endDate
    };
  },

  /**
   * Parseia comando de assinatura de cartão
   * Formato: #assinatura VALOR DESCRIÇÃO [DIA] [@CARTAO]
   * Exemplos:
   * - #assinatura 55,90 netflix (dia 1, cartão padrão)
   * - #assinatura 55,90 netflix 10 (dia 10, cartão padrão)
   * - #assinatura 29,90 spotify 15 @nubank (dia 15, cartão nubank)
   */
  parseSubscriptionCommand(parts: string[]): ParsedCommand {
    if (parts.length < 2) {
      return { type: 'unknown' };
    }

    // Primeira parte é o valor
    const amountStr = parts[0].replace(',', '.');
    const amount = parseFloat(amountStr);

    if (isNaN(amount) || amount <= 0) {
      return { type: 'unknown' };
    }

    // Segunda parte é o início da descrição
    let description = '';
    let dayOfMonth = 1; // Padrão: dia 1
    let cardAlias: string | undefined;

    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];

      // Verifica se é um alias de cartão (@cartao)
      if (part.startsWith('@')) {
        cardAlias = part.substring(1);
        continue;
      }

      // Verifica se é um número (dia do mês)
      const dayMatch = part.match(/^(\d+)$/);
      if (dayMatch && parseInt(dayMatch[1]) >= 1 && parseInt(dayMatch[1]) <= 31) {
        dayOfMonth = parseInt(dayMatch[1]);
        continue;
      }

      // Caso contrário, é parte da descrição
      if (description) {
        description += ' ';
      }
      description += part;
    }

    if (!description) {
      return { type: 'unknown' };
    }

    return {
      type: 'assinatura',
      amount,
      description,
      dayOfMonth,
      cardAlias
    };
  },

  /**
   * Parseia comando de adiantar parcelas
   * Formato: #adiantar ID_PARCELA [PARCELAS]
   * Ex: #adiantar abc123 (adiantar primeira parcela)
   * Ex: #adiantar abc123 1 2 3 (adiantar parcelas 1, 2, 3)
   */
  parseAdvanceCommand(parts: string[]): ParsedCommand {
    if (parts.length < 1) {
      return { type: 'unknown' };
    }

    const transactionId = parts[0];
    const advanceInstallments: number[] = [];

    // Se houver números após o ID, são as parcelas
    if (parts.length > 1) {
      for (let i = 1; i < parts.length; i++) {
        const num = parseInt(parts[i]);
        if (!isNaN(num)) {
          advanceInstallments.push(num);
        }
      }
    } else {
      // Se não especificou, adianta a primeira parcela
      advanceInstallments.push(1);
    }

    return {
      type: 'adiantar',
      transactionId,
      advanceInstallments
    };
  },

  /**
   * Gera mensagem de ajuda
   */
  getHelpMessage(): string {
    return `*FinControl - Comandos WhatsApp*

📝 *Registrar Gastos:*
#cartao 150 restaurante
#cartao 500 eletro 3x
#cartao 150 ifood @nubank
#gasto 50 uber
#conta 500 conserto

💳 *Assinaturas de Cartão:*
#assinatura 55,90 netflix 10
#assinatura 29,90 spotify 15 @nubank

💰 *Registrar Receitas:*
#receita 3000 salario
#extra 500 freelance
#recorrente 3000 salario
#recorrente 3000 salario 5
#recorrente 3000 salario 5 31/12/2025

📊 *Consultas:*
#saldo - Mês atual
#saldo 0 - Mês anterior
#saldo 1 - Próximo mês
#saldo 2 - Daqui a 2 meses
#fatura - Faturas dos cartões (mês atual e anterior)
#cartoes - Lista seus cartões
#parcelas - Lista transações parceladas para adiantar
#caixinhas - Suas caixinhas de poupança
#perfil - Mostra sua conta vinculada

⚡ *Outros:*
#adiantar CÓDIGO 1 2 3 - Adiantar parcelas (use #parcelas para ver os códigos)

ℹ️ *Ajuda:*
#ajuda - Mostra esta mensagem`;
  }
};
