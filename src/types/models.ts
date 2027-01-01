import type {Timestamp} from 'firebase/firestore';

export type Platform = 'shopee' | 'tiktok' | 'manual';
export type MovementPlatform = Platform | 'warehouse';
export type OrderStatus =
  | 'pending'
  | 'processing'
  | 'shipped'
  | 'completed'
  | 'cancelled'
  | 'returned';
export type OrderSource = 'manual' | 'webhook_sim' | 'csv_import';
export type MovementType =
  | 'order_in'
  | 'order_cancelled'
  | 'order_returned'
  | 'restock'
  | 'adjustment';
export type ExpenseCategory =
  | 'ads_shopee'
  | 'ads_tiktok'
  | 'packing'
  | 'operational'
  | 'other';
export type LogPlatform = 'shopee' | 'tiktok' | 'system';
export type LogEventType =
  | 'order_webhook'
  | 'stock_sync'
  | 'token_refresh'
  | 'csv_import';
export type LogStatus = 'success' | 'warning' | 'error';

export const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
export const SKU_REGEX = /^[A-Z0-9_\-]+$/;
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const LIMITS = {
  workspaceName: 80,
  shopName: 80,
  sku: 40,
  productName: 120,
  category: 60,
  marketplaceId: 64,
  orderSn: 64,
  customerLabel: 60,
  note: 180,
  expenseTitle: 120,
  logSummary: 240,
} as const;

export interface Workspace {
  id: string;
  ownerId: string;
  name: string;
  shopeeConnected: boolean;
  tiktokConnected: boolean;
  shopeeShopName: string;
  tiktokShopName: string;
  shopeeFeePct: number;
  tiktokFeePct: number;
  affiliateFeePct: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Product {
  id: string;
  workspaceId: string;
  ownerId: string;
  sku: string;
  name: string;
  category: string;
  stock: number;
  minStock: number;
  costPrice: number;
  sellPrice: number;
  shopeeItemId: string;
  tiktokProductId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Order {
  id: string;
  workspaceId: string;
  ownerId: string;
  orderSn: string;
  platform: Platform;
  customerLabel: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
  grossAmount: number;
  platformFee: number;
  affiliateFee: number;
  voucherDiscount: number;
  shippingSubsidy: number;
  netRevenue: number;
  netProfit: number;
  status: OrderStatus;
  stockApplied: boolean;
  source: OrderSource;
  orderDate: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StockMovement {
  id: string;
  workspaceId: string;
  ownerId: string;
  productId: string;
  sku: string;
  productName: string;
  type: MovementType;
  platform: MovementPlatform;
  delta: number;
  stockBefore: number;
  stockAfter: number;
  refOrderSn: string;
  note: string;
  createdAt: Timestamp | null;
}

export interface Expense {
  id: string;
  workspaceId: string;
  ownerId: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  expenseDate: string;
  createdAt: Timestamp | null;
}

export interface IntegrationLog {
  id: string;
  workspaceId: string;
  ownerId: string;
  platform: LogPlatform;
  eventType: LogEventType;
  status: LogStatus;
  summary: string;
  createdAt: Timestamp | null;
}

export interface IntegrationStatusResponse {
  shopee: {
    configured: boolean;
    missing: string[];
    hasRedirectUrl: boolean;
    webhookPath: string;
    apiVersion: string;
  };
  tiktok: {
    configured: boolean;
    missing: string[];
    hasRedirectUrl: boolean;
    webhookPath: string;
    apiVersion: string;
  };
}

export type NavTab =
  | 'overview'
  | 'orders'
  | 'inventory'
  | 'finance'
  | 'api_design';
