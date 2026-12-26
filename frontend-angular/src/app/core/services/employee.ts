import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { ApiService } from './api.service';
import { Employee } from '../models/employee.model';

interface ApiEmployee {
  id: string;
  employee_id: string;
  full_name: string;
  email: string;
  username: string;
  role: string;
  department: string;
  position: string | null;
  phone?: string | null;
  hire_date?: string | null;
  base_salary: number;
  shift?: string;
  status: string;
}

@Injectable({ providedIn: 'root' })
export class EmployeeService {
  private readonly api = inject(ApiService);
  private readonly loadingSubject = new BehaviorSubject<boolean>(false);
  readonly loading$: Observable<boolean> = this.loadingSubject.asObservable();
  private readonly errorSubject = new BehaviorSubject<string | null>(null);
  readonly error$: Observable<string | null> = this.errorSubject.asObservable();

  private mapEmployee(row: ApiEmployee): Employee {
    return {
      ...row,
      position: row.position ?? undefined,
      name: row.full_name,
      salary: Number(row.base_salary) || 0
    };
  }

  async getEmployees(): Promise<Employee[]> {
    this.loadingSubject.next(true);
    this.errorSubject.next(null);
    try {
      const rows = await this.api.get<ApiEmployee[]>('/users?limit=100');
      return rows.map(row => this.mapEmployee(row));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load employees.';
      this.errorSubject.next(message);
      return [];
    } finally {
      this.loadingSubject.next(false);
    }
  }

  async getEmployeeById(id: string): Promise<Employee | null> {
    this.loadingSubject.next(true);
    this.errorSubject.next(null);
    try {
      const row = await this.api.get<ApiEmployee>(`/users/${encodeURIComponent(id)}`);
      return this.mapEmployee(row);
    } catch (error: unknown) {
      this.errorSubject.next(error instanceof Error ? error.message : 'Failed to load employee.');
      return null;
    } finally {
      this.loadingSubject.next(false);
    }
  }

  async addEmployee(employee: Employee): Promise<boolean> {
    this.loadingSubject.next(true);
    this.errorSubject.next(null);
    try {
      const fullName = employee.full_name || employee.name ||
        [employee['first_name'], employee['last_name']].filter(Boolean).join(' ').trim();
      const payload = {
        employee_id: employee['employee_id'],
        full_name: fullName,
        email: employee.email,
        username: employee['username'],
        department: employee.department,
        role: employee.role === 'hr' ? 'hr' : 'employee',
        position: employee.position || null,
        phone: employee['phone'] || null,
        hire_date: employee['hire_date'] || null,
        base_salary: Number(employee.salary ?? employee['base_salary'] ?? 0),
        shift: employee['shift'] || 'morning',
        initialPassword: employee['initialPassword']
      };
      if (!payload.employee_id || !payload.full_name || !payload.email || !payload.department) {
        throw new Error('Employee ID, full name, email and department are required.');
      }
      await this.api.post<ApiEmployee>('/users', payload);
      return true;
    } catch (error: unknown) {
      this.errorSubject.next(error instanceof Error ? error.message : 'Failed to create employee.');
      return false;
    } finally {
      this.loadingSubject.next(false);
    }
  }

  async updateEmployee(id: string, employee: Partial<Employee>): Promise<boolean> {
    this.loadingSubject.next(true);
    this.errorSubject.next(null);
    try {
      const payload: Record<string, unknown> = { ...employee };
      if (employee.name || employee.full_name) payload['full_name'] = employee.full_name || employee.name;
      if (employee.salary !== undefined) payload['base_salary'] = Number(employee.salary);
      if (payload['hire_date'] === '') payload['hire_date'] = null;
      if (payload['position'] === '') payload['position'] = null;
      if (payload['phone'] === '') payload['phone'] = null;
      delete payload['name'];
      delete payload['salary'];
      delete payload['first_name'];
      delete payload['last_name'];
      await this.api.patch<ApiEmployee>(`/users/${encodeURIComponent(id)}`, payload);
      return true;
    } catch (error: unknown) {
      this.errorSubject.next(error instanceof Error ? error.message : 'Failed to update employee.');
      return false;
    } finally {
      this.loadingSubject.next(false);
    }
  }

  async deleteEmployee(id: string): Promise<boolean> {
    this.loadingSubject.next(true);
    this.errorSubject.next(null);
    try {
      await this.api.delete<ApiEmployee>(`/users/${encodeURIComponent(id)}`);
      return true;
    } catch (error: unknown) {
      this.errorSubject.next(error instanceof Error ? error.message : 'Failed to deactivate employee.');
      return false;
    } finally {
      this.loadingSubject.next(false);
    }
  }
}
