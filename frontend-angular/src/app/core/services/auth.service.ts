import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';

export interface AuthUser {
  id: string;
  employee_id: string;
  full_name: string;
  email: string;
  username: string;
  role: string;
  department: string;
  position?: string | null;
  status: string;
}

interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: AuthUser;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);

  async login(username: string, password: string): Promise<AuthUser> {
    const result = await this.api.post<LoginResponse>('/auth/login', { username, password });
    localStorage.setItem('accessToken', result.accessToken);
    localStorage.setItem('currentUser', JSON.stringify(result.user));
    return result.user;
  }

  logout(): void {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('currentUser');
  }

  getCurrentUser(): AuthUser | null {
    const value = localStorage.getItem('currentUser');
    if (!value) return null;
    try {
      return JSON.parse(value) as AuthUser;
    } catch {
      this.logout();
      return null;
    }
  }

  isAuthenticated(): boolean {
    return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem('accessToken'));
  }
}
