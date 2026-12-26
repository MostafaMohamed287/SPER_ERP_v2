import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';

export interface MetricItem {
  label: string;
  value: string;
  note: string;
  icon: string;
  status: 'connected' | 'not_connected' | 'error' | 'empty';
  detail?: string;
}

export interface DashboardOverview {
  totalEmployees: MetricItem;
  attendanceToday: MetricItem;
  pendingRequests: MetricItem;
  inventoryAlerts: MetricItem;
  monthlyPayroll: MetricItem;
  financialSummary: MetricItem;
  isBackendConnected: boolean;
  statusMessage: string;
  lastUpdated: Date | null;
}

interface DashboardResponse extends Omit<DashboardOverview, 'lastUpdated'> {
  lastUpdated: string | null;
}

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly api = inject(ApiService);

  async getDashboardMetrics(): Promise<DashboardOverview> {
    const result = await this.api.get<DashboardResponse>('/dashboard/overview');
    return {
      ...result,
      lastUpdated: result.lastUpdated ? new Date(result.lastUpdated) : null
    };
  }
}
