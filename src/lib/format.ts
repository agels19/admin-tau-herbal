import type {Timestamp} from 'firebase/firestore';
import type {
  ExpenseCategory,
  MovementType,
  OrderStatus,
  Platform,
} from '../types/models';

const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

const numFormatter = new Intl.NumberFormat('id-ID');

export function formatIDR(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return idrFormatter.format(safe);
}

export function formatIDRCompact(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1)} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1)} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
  }
  return formatIDR(safe);
}

export function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return numFormatter.format(safe);
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateShort(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTimestamp(ts: Timestamp | null | undefined): string {
  if (!ts || typeof ts.toDate !== 'function') return '-';
  return ts.toDate().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function platformLabel(platform: Platform | 'warehouse' | 'system'): string {
  switch (platform) {
    case 'shopee':
      return 'Shopee';
    case 'tiktok':
      return 'TikTok Shop';
    case 'manual':
      return 'Manual';
    case 'warehouse':
      return 'Gudang';
    case 'system':
      return 'Sistem';
  }
}

export function statusLabel(status: OrderStatus): string {
  switch (status) {
    case 'pending':
      return 'Menunggu Bayar';
    case 'processing':
      return 'Perlu Dikirim';
    case 'shipped':
      return 'Dikirim';
    case 'completed':
      return 'Selesai';
    case 'cancelled':
      return 'Dibatalkan';
    case 'returned':
      return 'Retur / RTS';
  }
}

export function movementTypeLabel(type: MovementType): string {
  switch (type) {
    case 'order_in':
      return 'Pesanan Masuk';
    case 'order_cancelled':
      return 'Pesanan Batal';
    case 'order_returned':
      return 'Retur Kembali';
    case 'restock':
      return 'Restok Gudang';
    case 'adjustment':
      return 'Penyesuaian';
  }
}

export function expenseCategoryLabel(cat: ExpenseCategory): string {
  switch (cat) {
    case 'ads_shopee':
      return 'Iklan Shopee Ads';
    case 'ads_tiktok':
      return 'Iklan TikTok Ads';
    case 'packing':
      return 'Bahan Packing';
    case 'operational':
      return 'Operasional & Gaji';
    case 'other':
      return 'Lain-lain';
  }
}

export function sanitizeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  const trimmed = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${trimmed.replace(/"/g, '""')}"`;
}

export function downloadCSV(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
