import { Component, OnInit, inject, signal, computed, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DashboardService, DashboardOverview } from '../../core/services/dashboard.service';

export interface DashboardStat {
  label: string;
  value: string;
  note: string;
  icon: string;
  status?: 'connected' | 'not_connected' | 'error' | 'empty';
  link?: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss'
})
export class Dashboard implements OnInit {
  private readonly dashboardService = inject(DashboardService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly isLoading = signal<boolean>(true);
  readonly errorMessage = signal<string | null>(null);
  readonly metrics = signal<DashboardOverview | null>(null);
  readonly loading = this.isLoading;

  readonly stats = computed<DashboardStat[]>(() => {
    const m = this.metrics();
    if (!m) {
      return [
        { label: 'Total Employees', value: '—', note: 'Loading...', icon: '♙', status: 'not_connected' },
        { label: 'Attendance Today', value: '—', note: 'Loading...', icon: '◷', status: 'not_connected', link: '/attendance' },
        { label: 'Pending Requests', value: '—', note: 'Loading...', icon: '▤', status: 'not_connected', link: '/attendance' },
        { label: 'Inventory Items', value: '—', note: 'Loading...', icon: '◈', status: 'not_connected' },
        { label: 'Monthly Payroll', value: '—', note: 'Loading...', icon: '＄', status: 'not_connected', link: '/finance/payroll' },
        { label: 'Financial Treasury', value: '—', note: 'Loading...', icon: '📊', status: 'not_connected', link: '/finance/reports' }
      ];
    }
    return [
      { ...m.totalEmployees },
      { ...m.attendanceToday, link: '/attendance' },
      { ...m.pendingRequests, link: '/attendance' },
      { ...m.inventoryAlerts },
      { ...m.monthlyPayroll, link: '/finance/payroll' },
      { ...m.financialSummary, link: '/finance/reports' }
    ];
  });

  readonly isBackendConnected = computed<boolean>(() => this.metrics()?.isBackendConnected ?? false);

  readonly lastUpdatedText = computed<string>(() => {
    const date = this.metrics()?.lastUpdated;
    if (!date) return 'Not yet fetched';
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  });

  async ngOnInit(): Promise<void> {
    await this.loadMetrics();
  }

  async loadMetrics(): Promise<void> {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.cdr.markForCheck();
    try {
      this.metrics.set(await this.dashboardService.getDashboardMetrics());
    } catch (err: unknown) {
      this.errorMessage.set(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      this.isLoading.set(false);
      this.cdr.markForCheck();
    }
  }

  async loadDashboardData(): Promise<void> {
    return this.loadMetrics();
  }
}
