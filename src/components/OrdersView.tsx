import {useMemo, useState, type FormEvent} from 'react';
import {Download, Plus, Search, Upload, X} from 'lucide-react';
import {createOrderAtomic, updateOrderStatusAtomic} from '../lib/firestoreService';
import {
  downloadCSV,
  formatDateShort,
  formatIDR,
  platformLabel,
  statusLabel,
  todayISO,
} from '../lib/format';
import type {Order, OrderStatus, Platform, Product, Workspace} from '../types/models';

interface OrdersViewProps {
  workspace: Workspace;
  ownerId: string;
  products: Product[];
  orders: Order[];
  showCreateModal: boolean;
  onCloseCreateModal: () => void;
  onOpenCreateModal: () => void;
  onNotice: (msg: string, tone?: 'success' | 'error') => void;
}

const ALL_STATUSES: OrderStatus[] = [
  'pending',
  'processing',
  'shipped',
  'completed',
  'cancelled',
  'returned',
];

export function OrdersView({
  workspace,
  ownerId,
  products,
  orders,
  showCreateModal,
  onCloseCreateModal,
  onOpenCreateModal,
  onNotice,
}: OrdersViewProps) {
  const [platformFilter, setPlatformFilter] = useState<'all' | Platform>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Create Order form state
  const [orderSn, setOrderSn] = useState('');
  const [platform, setPlatform] = useState<Platform>('shopee');
  const [customerLabel, setCustomerLabel] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [unitPrice, setUnitPrice] = useState(0);
  const [voucherDiscount, setVoucherDiscount] = useState(0);
  const [shippingSubsidy, setShippingSubsidy] = useState(0);
  const [orderDate, setOrderDate] = useState(todayISO());
  const [status, setStatus] = useState<OrderStatus>('processing');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === (productId || products[0]?.id)),
    [products, productId],
  );

  const effectiveUnitPrice = unitPrice > 0 ? unitPrice : selectedProduct?.sellPrice ?? 0;
  const grossPreview = quantity * effectiveUnitPrice;
  const feePct =
    platform === 'shopee'
      ? workspace.shopeeFeePct
      : platform === 'tiktok'
        ? workspace.tiktokFeePct
        : 0;
  const platformFeePreview = Math.round((grossPreview * feePct) / 100);
  const affiliateFeePreview =
    platform === 'tiktok'
      ? Math.round((grossPreview * workspace.affiliateFeePct) / 100)
      : 0;
  const netRevenuePreview =
    grossPreview - platformFeePreview - affiliateFeePreview - voucherDiscount - shippingSubsidy;
  const netProfitPreview =
    netRevenuePreview - quantity * (selectedProduct?.costPrice ?? 0);

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((o) => {
      if (platformFilter !== 'all' && o.platform !== platformFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (q) {
        const hit =
          o.orderSn.toLowerCase().includes(q) ||
          o.sku.toLowerCase().includes(q) ||
          o.productName.toLowerCase().includes(q) ||
          o.customerLabel.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [orders, platformFilter, statusFilter, searchTerm]);

  function openModalFresh() {
    const first = products[0];
    setProductId(first?.id ?? '');
    setUnitPrice(first?.sellPrice ?? 0);
    setOrderSn('');
    setCustomerLabel('');
    setQuantity(1);
    setVoucherDiscount(0);
    setShippingSubsidy(0);
    setOrderDate(todayISO());
    setStatus('processing');
    setFormError(null);
    onOpenCreateModal();
  }

  async function handleSubmitOrder(e: FormEvent) {
    e.preventDefault();
    if (!selectedProduct) {
      setFormError('Tambahkan produk terlebih dahulu di menu Stok Real-Time.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const autoSn =
        orderSn.trim() ||
        `${platform === 'shopee' ? 'SP' : platform === 'tiktok' ? 'TTS' : 'MNL'}${Date.now()
          .toString()
          .slice(-8)}`;
      const res = await createOrderAtomic(workspace.id, ownerId, {
        orderSn: autoSn,
        platform,
        customerLabel: customerLabel.trim() || 'Pembeli',
        productId: selectedProduct.id,
        quantity,
        unitPrice: effectiveUnitPrice,
        platformFee: platformFeePreview,
        affiliateFee: affiliateFeePreview,
        voucherDiscount,
        shippingSubsidy,
        status,
        source: 'manual',
        orderDate,
      });
      onNotice(
        `Pesanan ${autoSn} disimpan. Stok ${selectedProduct.sku} otomatis berubah: ${res.stockBefore} → ${res.stockAfter}.`,
      );
      onCloseCreateModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan pesanan.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(order: Order, nextStatus: OrderStatus) {
    setUpdatingId(order.id);
    try {
      await updateOrderStatusAtomic(workspace.id, ownerId, order, nextStatus);
      const restocked =
        ['cancelled', 'returned'].includes(nextStatus) && order.stockApplied;
      onNotice(
        restocked
          ? `Status ${order.orderSn} menjadi ${statusLabel(nextStatus)}. Stok ${order.sku} otomatis kembali +${order.quantity} pcs.`
          : `Status pesanan ${order.orderSn} diperbarui menjadi ${statusLabel(nextStatus)}.`,
      );
    } catch (err) {
      onNotice(
        err instanceof Error ? err.message : 'Gagal memperbarui status pesanan.',
        'error',
      );
    } finally {
      setUpdatingId(null);
    }
  }

  function handleExportCsv() {
    downloadCSV(
      `niagasync-pesanan-${todayISO()}.csv`,
      [
        'No Pesanan',
        'Tanggal',
        'Platform',
        'Status',
        'Pembeli',
        'SKU',
        'Produk',
        'Qty',
        'Omzet Kotor',
        'Biaya Admin',
        'Komisi Afiliasi',
        'Voucher Toko',
        'Subsidi Ongkir',
        'Pendapatan Bersih',
        'HPP Total',
        'Laba Bersih',
      ],
      filteredOrders.map((o) => [
        o.orderSn,
        o.orderDate,
        platformLabel(o.platform),
        statusLabel(o.status),
        o.customerLabel,
        o.sku,
        o.productName,
        o.quantity,
        o.grossAmount,
        o.platformFee,
        o.affiliateFee,
        o.voucherDiscount,
        o.shippingSubsidy,
        o.netRevenue,
        o.quantity * o.unitCost,
        o.netProfit,
      ]),
    );
  }

  async function handleImportCsvFile(file: File) {
    setImportingCsv(true);
    try {
      const text = await file.text();
      const lines = text
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        onNotice('File CSV kosong atau tidak memiliki baris data.', 'error');
        return;
      }
      const header = lines[0].toLowerCase().split(',').map((h) => h.replace(/"/g, '').trim());
      const skuIdx = header.findIndex((h) => h.includes('sku'));
      const qtyIdx = header.findIndex((h) => h.includes('qty') || h.includes('jumlah'));
      const snIdx = header.findIndex((h) => h.includes('pesanan') || h.includes('order'));
      const platIdx = header.findIndex((h) => h.includes('platform') || h.includes('kanal'));
      if (skuIdx === -1 || qtyIdx === -1) {
        onNotice('CSV wajib memiliki kolom SKU dan Qty/Jumlah.', 'error');
        return;
      }

      let successCount = 0;
      let skipCount = 0;
      for (const rawLine of lines.slice(1, 21)) {
        const cols = rawLine.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
        const skuVal = (cols[skuIdx] || '').toUpperCase();
        const prod = products.find((p) => p.sku === skuVal);
        const qtyVal = Math.max(1, Math.trunc(Number(cols[qtyIdx]) || 0));
        if (!prod || qtyVal <= 0 || prod.stock < qtyVal) {
          skipCount += 1;
          continue;
        }
        const platRaw = (platIdx >= 0 ? cols[platIdx] : '').toLowerCase();
        const plat: Platform = platRaw.includes('tiktok')
          ? 'tiktok'
          : platRaw.includes('manual')
            ? 'manual'
            : 'shopee';
        const snVal =
          (snIdx >= 0 && cols[snIdx]) || `CSV-${Date.now().toString(36).toUpperCase()}-${successCount}`;
        const gross = qtyVal * prod.sellPrice;
        const pFeePct =
          plat === 'shopee'
            ? workspace.shopeeFeePct
            : plat === 'tiktok'
              ? workspace.tiktokFeePct
              : 0;
        await createOrderAtomic(workspace.id, ownerId, {
          orderSn: snVal,
          platform: plat,
          customerLabel: 'Import CSV',
          productId: prod.id,
          quantity: qtyVal,
          unitPrice: prod.sellPrice,
          platformFee: Math.round((gross * pFeePct) / 100),
          affiliateFee:
            plat === 'tiktok'
              ? Math.round((gross * workspace.affiliateFeePct) / 100)
              : 0,
          voucherDiscount: 0,
          shippingSubsidy: 0,
          status: 'processing',
          source: 'csv_import',
          orderDate: todayISO(),
        });
        successCount += 1;
      }
      onNotice(
        `Import CSV selesai: ${successCount} pesanan masuk & stok terpotong${skipCount > 0 ? `, ${skipCount} baris dilewati (SKU tidak cocok / stok kurang)` : ''}.`,
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Gagal membaca file CSV.', 'error');
    } finally {
      setImportingCsv(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {(['all', 'shopee', 'tiktok', 'manual'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setPlatformFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                platformFilter === tab
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab === 'all' ? 'Semua Kanal' : platformLabel(tab)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap">
            <Upload className="h-3.5 w-3.5" />
            {importingCsv ? 'Memproses...' : 'Import CSV'}
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              disabled={importingCsv || products.length === 0}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportCsvFile(file);
                e.currentTarget.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openModalFresh}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Catat Pesanan
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari no. pesanan, SKU, atau pembeli..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter status pesanan"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value="all">Semua Status</option>
              {ALL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {filteredOrders.length} pesanan
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="px-5 py-3">No. Pesanan</th>
                <th className="px-4 py-3">Kanal</th>
                <th className="px-4 py-3">Produk / SKU</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Omzet</th>
                <th className="px-4 py-3 text-right">Potongan</th>
                <th className="px-4 py-3 text-right">Laba Bersih</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.map((o) => {
                const totalFees =
                  o.platformFee + o.affiliateFee + o.voucherDiscount + o.shippingSubsidy;
                const isTerminal = ['cancelled', 'returned'].includes(o.status);
                return (
                  <tr key={o.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <p className="font-mono text-xs font-semibold text-slate-900">{o.orderSn}</p>
                      <p className="text-xs text-slate-500">
                        {formatDateShort(o.orderDate)} · {o.customerLabel}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {platformLabel(o.platform)}
                      {o.source === 'webhook_sim' ? (
                        <span className="block text-[11px] font-normal text-blue-700">
                          via webhook
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <p className="max-w-[200px] truncate text-xs font-medium text-slate-900">
                        {o.productName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">{o.sku}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 tabular-nums">
                      {o.quantity}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                      {formatIDR(o.grossAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      -{formatIDR(totalFees)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        isTerminal
                          ? 'text-slate-400 line-through'
                          : o.netProfit >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {formatIDR(o.netProfit)}
                    </td>
                    <td className="px-5 py-3">
                      {isTerminal ? (
                        <span className="text-xs font-medium text-rose-700 whitespace-nowrap">
                          {statusLabel(o.status)}
                        </span>
                      ) : (
                        <select
                          aria-label={`Ubah status ${o.orderSn}`}
                          disabled={updatingId === o.id}
                          value={o.status}
                          onChange={(e) =>
                            void handleStatusChange(o, e.target.value as OrderStatus)
                          }
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 disabled:opacity-60"
                        >
                          {ALL_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {statusLabel(s)}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-sm text-slate-500">
                    Tidak ada pesanan yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {showCreateModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Catat Pesanan Baru</h2>
                <p className="text-xs text-slate-500">
                  Stok produk berkurang otomatis dan laba bersih langsung terhitung.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseCreateModal}
                aria-label="Tutup form pesanan"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError ? (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                {formError}
              </div>
            ) : null}

            <form onSubmit={(e) => void handleSubmitOrder(e)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Platform</label>
                  <select
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value as Platform)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="shopee">Shopee</option>
                    <option value="tiktok">TikTok Shop</option>
                    <option value="manual">Manual / WhatsApp</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    No. Pesanan (opsional)
                  </label>
                  <input
                    type="text"
                    value={orderSn}
                    onChange={(e) => setOrderSn(e.target.value)}
                    placeholder="Otomatis jika dikosongkan"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Produk (SKU)</label>
                <select
                  value={selectedProduct?.id ?? ''}
                  onChange={(e) => {
                    const next = products.find((p) => p.id === e.target.value);
                    setProductId(e.target.value);
                    if (next) setUnitPrice(next.sellPrice);
                  }}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {products.length === 0 ? (
                    <option value="">Belum ada produk</option>
                  ) : (
                    products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name} (Stok: {p.stock})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Qty</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Harga Satuan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={effectiveUnitPrice}
                    onChange={(e) => setUnitPrice(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Pembeli</label>
                  <input
                    type="text"
                    value={customerLabel}
                    onChange={(e) => setCustomerLabel(e.target.value)}
                    placeholder="cth: Budi S."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Voucher Toko (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={voucherDiscount}
                    onChange={(e) => setVoucherDiscount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Subsidi Ongkir (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={shippingSubsidy}
                    onChange={(e) => setShippingSubsidy(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Status Awal</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OrderStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="pending">Menunggu Bayar</option>
                  <option value="processing">Perlu Dikirim</option>
                  <option value="shipped">Dikirim</option>
                  <option value="completed">Selesai</option>
                </select>
              </div>

              {selectedProduct ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <div className="flex items-center justify-between py-0.5 text-slate-600">
                    <span>Simulasi Stok {selectedProduct.sku}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {selectedProduct.stock} → {selectedProduct.stock - quantity} pcs
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-0.5 text-slate-600">
                    <span>
                      Biaya Admin ({feePct}%) + Afiliasi (
                      {platform === 'tiktok' ? workspace.affiliateFeePct : 0}%)
                    </span>
                    <span className="font-mono text-slate-800 tabular-nums">
                      -{formatIDR(platformFeePreview + affiliateFeePreview)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between border-t border-slate-200 pt-1.5 font-medium text-slate-900">
                    <span>Estimasi Laba Bersih Pesanan</span>
                    <span
                      className={`font-mono tabular-nums ${
                        netProfitPreview >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatIDR(netProfitPreview)}
                    </span>
                  </div>
                </div>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onCloseCreateModal}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || !selectedProduct}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan & Potong Stok'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
