import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error?: { code?: string; message?: string };
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = (environment.apiUrl || '/api/v1').replace(/\/$/, '');

  get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  post<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>('POST', path, body);
  }

  patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>('PATCH', path, body);
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    try {
      const response = await firstValueFrom(
        this.http.request<ApiEnvelope<T>>(method, `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`, {
          body,
          withCredentials: false
        })
      );
      if (!response?.success) throw new Error('The API returned an unsuccessful response.');
      return response.data;
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse) {
        const message = error.error?.error?.message || error.error?.message || error.message || 'API request failed.';
        throw new Error(message);
      }
      throw error instanceof Error ? error : new Error('Unknown API error.');
    }
  }
}
