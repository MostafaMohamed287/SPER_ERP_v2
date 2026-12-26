import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';

export type WarehouseType = 'raw' | 'finished' | 'general';
export type TransactionType = 'in' | 'out';

export interface InventoryItem {
  id: string;
  name: string;
  name_ar: string | null;
  category: string;
  category_ar: string | null;
  quantity: number;
  min_quantity: number;
  last_purchase_price: number;
  supplier_name: string | null;
  warehouse_type: WarehouseType;
  life_time_percentage: number | null;
  created_at: string;
  updated_at: string;
}

export interface InventoryTransaction {
  id: string;
  item_id: string | null;
  item_name: string | null;
  transaction_type: TransactionType;
  quantity: number;
  requested_by: string | null;
  processed_by: string | null;
  date: string;
}

export interface ItemDto {
  name: string;
  name_ar?: string | null;
  category: string;
  category_ar?: string | null;
  min_quantity: number;
  last_purchase_price: number;
  supplier_name?: string | null;
  warehouse_type: WarehouseType;
}

export interface TransactionDto {
  item_id: string;
  type: TransactionType;
  quantity: number;
}

export interface ListResult<T> { data: T[]; error: string | null; }
export interface ActionResult { success: boolean; error?: string; }

@Injectable({ providedIn: 'root' })
export class InventoryService {
  private readonly api = inject(ApiService);

  async getItems(): Promise<ListResult<InventoryItem>> {
    try {
      const data = await this.api.get<InventoryItem[]>('/inventory/items?limit=200');
      return { data, error: null };
    } catch (error: unknown) {
      return { data: [], error: error instanceof Error ? error.message : 'Could not load inventory items.' };
    }
  }

  async getTransactions(limit = 100): Promise<ListResult<InventoryTransaction>> {
    try {
      const data = await this.api.get<InventoryTransaction[]>(`/inventory/transactions?limit=${limit}`);
      return { data, error: null };
    } catch (error: unknown) {
      return { data: [], error: error instanceof Error ? error.message : 'Could not load inventory movements.' };
    }
  }

  async createItem(dto: ItemDto): Promise<ActionResult> {
    try {
      await this.api.post<InventoryItem>('/inventory/items', dto);
      return { success: true };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : 'Could not create item.' };
    }
  }

  async updateItem(id: string, dto: ItemDto): Promise<ActionResult> {
    try {
      await this.api.patch<InventoryItem>(`/inventory/items/${encodeURIComponent(id)}`, dto);
      return { success: true };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : 'Could not update item.' };
    }
  }

  async recordTransaction(dto: TransactionDto): Promise<ActionResult> {
    try {
      await this.api.post('/inventory/transactions', dto);
      return { success: true };
    } catch (error: unknown) {
      return { success: false, error: error instanceof Error ? error.message : 'Could not save stock movement.' };
    }
  }
}
