import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';

export interface PayrollRecord {
  id: string;
  employee_id?: string;
  employee_name: string;
  department?: string;
  month: string;
  base_salary: number;
  overtime_pay: number;
  bonuses: number;
  performance_bonus?: number;
  penalties: number;
  late_deductions: number;
  absence_deductions: number;
  net_salary: number;
  status: 'processing' | 'funds_released' | 'paid' | string;
  paid_date?: string;
  created_at?: string;
}

export interface ExpenseRecord {
  id: string;
  employee_id?: string;
  employee_name: string;
  type: string;
  amount: number;
  date: string;
  description: string;
  status: 'pending' | 'approved' | 'rejected' | string;
  created_at?: string;
}

export interface CreateExpenseDto {
  type: string;
  amount: number;
  date: string;
  description: string;
}

export interface SafeAccount {
  id: string;
  name: string;
  balance: number;
  is_active: boolean;
}

export interface BankAccount {
  id: string;
  bank_name: string;
  account_number?: string;
  branch?: string;
  balance: number;
  is_active: boolean;
}

export interface FinancialReportSummary {
  isConfigured: boolean;
  totalRevenue: number;
  totalExpenses: number;
  totalPayroll: number;
  netOperatingResult: number;
  safesBalance: number;
  banksBalance: number;
  totalLiquidity: number;
  revenueStatus: 'connected' | 'not_connected' | 'empty';
  expensesStatus: 'connected' | 'not_connected' | 'empty';
  payrollStatus: 'connected' | 'not_connected' | 'empty';
  treasuryStatus: 'connected' | 'not_connected' | 'empty';
  notes: string[];
}

export interface ExpenseCategoryBreakdown {
  category: string;
  totalAmount: number;
  count: number;
}

@Injectable({ providedIn: 'root' })
export class FinanceService {
  private readonly api = inject(ApiService);

  async getPayrollRecords(month?: string): Promise<{ data: PayrollRecord[]; error: string | null }> {
    try {
      const queryParts = ['limit=100'];
      if (month && month !== 'all') queryParts.push(`month=${encodeURIComponent(month)}`);
      const query = `?${queryParts.join('&')}`;
      const data = await this.api.get<PayrollRecord[]>(`/finance/payroll${query}`);
      return { data, error: null };
    } catch (error: unknown) {
      return { data: [], error: error instanceof Error ? error.message : 'Could not load payroll records.' };
    }
  }

  async updatePayrollStatus(
    id: string,
    newStatus: 'processing' | 'funds_released' | 'paid'
  ): Promise<{ success: boolean; error: string | null }> {
    if (newStatus === 'processing') {
      return { success: false, error: 'Payroll cannot be moved back to processing from this screen.' };
    }
    try {
      await this.api.patch(`/finance/payroll/${encodeURIComponent(id)}/status`, { status: newStatus });
      return { success: true, error: null };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : 'Could not update payroll status.' };
    }
  }

  async releaseAllFundsForMonth(month: string): Promise<{ success: boolean; count: number; error: string | null }> {
    try {
      const result = await this.api.post<{ count: number }>('/finance/payroll/release-month', { month });
      return { success: true, count: result.count, error: null };
    } catch (error: unknown) {
      return { success: false, count: 0, error: error instanceof Error ? error.message : 'Bulk release failed.' };
    }
  }

  async getExpenses(statusFilter?: string): Promise<{ data: ExpenseRecord[]; error: string | null }> {
    try {
      const queryParts = ['limit=100'];
      if (statusFilter && statusFilter !== 'all') queryParts.push(`status=${encodeURIComponent(statusFilter)}`);
      const query = `?${queryParts.join('&')}`;
      const data = await this.api.get<ExpenseRecord[]>(`/finance/expenses${query}`);
      return { data, error: null };
    } catch (error: unknown) {
      return { data: [], error: error instanceof Error ? error.message : 'Could not load expense claims.' };
    }
  }

  async submitExpense(dto: CreateExpenseDto): Promise<{ success: boolean; error: string | null }> {
    try {
      // The server derives employee identity from the authenticated account, not from the browser payload.
      await this.api.post('/finance/expenses', {
        type: dto.type,
        amount: dto.amount,
        date: dto.date,
        description: dto.description
      });
      return { success: true, error: null };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : 'Expense submission failed.' };
    }
  }

  async updateExpenseStatus(
    id: string,
    newStatus: 'approved' | 'rejected'
  ): Promise<{ success: boolean; error: string | null }> {
    try {
      await this.api.patch(`/finance/expenses/${encodeURIComponent(id)}/status`, { status: newStatus });
      return { success: true, error: null };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : 'Could not update expense status.' };
    }
  }

  async getFinancialReportSummary(): Promise<FinancialReportSummary> {
    return this.api.get<FinancialReportSummary>('/finance/reports/summary');
  }

  async getExpenseBreakdown(): Promise<ExpenseCategoryBreakdown[]> {
    return this.api.get<ExpenseCategoryBreakdown[]>('/finance/reports/expense-breakdown');
  }
}
