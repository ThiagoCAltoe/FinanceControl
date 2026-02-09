const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

export async function apiRequest(
  endpoint: string,
  options: RequestInit = {}
) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Erro desconhecido' }));
    throw new Error(error.error || 'Erro na requisição');
  }

  return response.json();
}

export const api = {
  // Auth
  async register(data: { name: string; email: string; password: string }) {
    return apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async login(data: { email: string; password: string }) {
    return apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getMe() {
    return apiRequest('/auth/me');
  },

  // Dashboard
  async getDashboard() {
    return apiRequest('/dashboard');
  },

  // Categories
  async getCategories(type?: 'expense' | 'income') {
    const query = type ? `?type=${type}` : '';
    return apiRequest(`/categories${query}`);
  },

  async createCategory(data: any) {
    return apiRequest('/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateCategory(id: string, data: any) {
    return apiRequest(`/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteCategory(id: string) {
    return apiRequest(`/categories/${id}`, {
      method: 'DELETE',
    });
  },

  // Cards
  async getCards() {
    return apiRequest('/cards');
  },

  async createCard(data: any) {
    return apiRequest('/cards', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // Accounts
  async getAccounts() {
    return apiRequest('/accounts');
  },

  async createAccount(data: any) {
    return apiRequest('/accounts', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateAccount(id: string, data: any) {
    return apiRequest(`/accounts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteAccount(id: string) {
    return apiRequest(`/accounts/${id}`, {
      method: 'DELETE',
    });
  },

  // Transactions
  async getTransactions(filters?: any) {
    const query = new URLSearchParams(filters).toString();
    return apiRequest(`/transactions${query ? `?${query}` : ''}`);
  },

  async getMonthTransactions(month: number, year: number) {
    return apiRequest(`/transactions/month/${month}/${year}`);
  },

  async createTransaction(data: any) {
    return apiRequest('/transactions', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async createCardSubscription(data: { description: string; amount: number; credit_card_id: string; category_id?: string; day_of_month: number }) {
    return apiRequest('/recurring-expenses/card-subscription', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateTransaction(id: string, data: any) {
    return apiRequest(`/transactions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteTransaction(id: string) {
    return apiRequest(`/transactions/${id}`, {
      method: 'DELETE',
    });
  },

  async getInstallments(id: string) {
    return apiRequest(`/transactions/${id}/installments`);
  },

  async advanceInstallments(id: string, installments: number[], discount?: number) {
    return apiRequest(`/transactions/${id}/advance`, {
      method: 'POST',
      body: JSON.stringify({ installments, discount }),
    });
  },

  async createQuickTransaction(data: { description: string; amount: number; credit_card_id: string }) {
    return apiRequest('/transactions/quick', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // Invoices
  async getInvoices(creditCardId?: string, status?: string) {
    const params = new URLSearchParams();
    if (creditCardId) params.append('credit_card_id', creditCardId);
    if (status) params.append('status', status);
    const query = params.toString();
    return apiRequest(`/invoices${query ? `?${query}` : ''}`);
  },

  async getInvoice(id: string) {
    return apiRequest(`/invoices/${id}`);
  },

  async getInvoiceTransactions(id: string) {
    return apiRequest(`/invoices/${id}/transactions`);
  },

  async getInvoiceReview(id: string) {
    return apiRequest(`/invoices/${id}/review`);
  },

  async getCurrentInvoice(cardId: string) {
    return apiRequest(`/invoices/card/${cardId}/current`);
  },

  async closeInvoice(id: string) {
    return apiRequest(`/invoices/${id}/close`, {
      method: 'POST',
    });
  },

  async payInvoice(id: string, data: { amount?: number; payment_date?: string; payment_method?: string; notes?: string }) {
    return apiRequest(`/invoices/${id}/pay`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async transferCredit(fromId: string, toId: string) {
    return apiRequest(`/invoices/${fromId}/transfer-credit/${toId}`, {
      method: 'POST',
    });
  },

  async recalculateInvoice(id: string) {
    return apiRequest(`/invoices/${id}/recalculate`, { method: 'POST' });
  },

  async getInvoicePayments(invoiceId: string) {
    return apiRequest(`/invoices/${invoiceId}/payments`);
  },

  async deleteInvoicePayment(paymentId: string) {
    return apiRequest(`/invoices/payments/${paymentId}`, {
      method: 'DELETE',
    });
  },

  async getAllInvoicePayments() {
    return apiRequest('/invoices/payments/all');
  },

  // Recurring Incomes
  async getRecurringIncomes() {
    return apiRequest('/recurring-incomes');
  },

  async createRecurringIncome(data: { description: string; amount: number; category_id?: string; day_of_month: number; start_date?: string; end_date?: string }) {
    return apiRequest('/recurring-incomes', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateRecurringIncome(id: string, data: { description?: string; amount?: number; category_id?: string; day_of_month?: number; end_date?: string }) {
    return apiRequest(`/recurring-incomes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteRecurringIncome(id: string) {
    return apiRequest(`/recurring-incomes/${id}`, {
      method: 'DELETE',
    });
  },

  async deleteRecurringExpense(id: string) {
    return apiRequest(`/recurring-expenses/${id}`, {
      method: 'DELETE',
    });
  },

  async generateRecurringIncomeForMonth(month: number, year: number) {
    return apiRequest(`/recurring-incomes/generate/${month}/${year}`, {
      method: 'POST',
    });
  },

  // WhatsApp
  async sendWhatsAppCode(whatsappNumber: string) {
    return apiRequest('/whatsapp/send-code', {
      method: 'POST',
      body: JSON.stringify({ whatsappNumber }),
    });
  },

  async verifyWhatsAppCode(code: string) {
    return apiRequest('/whatsapp/verify-code', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },

  async unlinkWhatsApp() {
    return apiRequest('/whatsapp/unlink', {
      method: 'DELETE',
    });
  },

  // Update Card Alias
  async updateCardAlias(cardId: string, alias: string) {
    return apiRequest(`/cards/${cardId}/alias`, {
      method: 'PATCH',
      body: JSON.stringify({ alias }),
    });
  },

  // Savings (Caixinhas)
  async getSavingsBoxes() {
    return apiRequest('/savings');
  },

  async createSavingsBox(data: { name: string; type: 'available' | 'goal'; target_amount?: number }) {
    return apiRequest('/savings', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateSavingsBox(id: string, data: { name?: string; target_amount?: number; is_active?: boolean }) {
    return apiRequest(`/savings/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteSavingsBox(id: string) {
    return apiRequest(`/savings/${id}`, {
      method: 'DELETE',
    });
  },

  async addSavingsMovement(data: { savings_box_id?: string | null; amount: number; description: string; reference_month: number; reference_year: number }) {
    return apiRequest('/savings/movements', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getSavingsMovements(filters?: { boxId?: string; month?: number; year?: number }) {
    const params = new URLSearchParams();
    if (filters?.boxId) params.append('boxId', filters.boxId);
    if (filters?.month) params.append('month', String(filters.month));
    if (filters?.year) params.append('year', String(filters.year));
    const query = params.toString();
    return apiRequest(`/savings/movements${query ? `?${query}` : ''}`);
  },

  async deleteSavingsMovement(id: string) {
    return apiRequest(`/savings/movements/${id}`, {
      method: 'DELETE',
    });
  },

  async transferToSavingsBox(data: { savings_box_id: string; amount: number; description: string; reference_month: number; reference_year: number }) {
    return apiRequest('/savings/transfer', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
};
