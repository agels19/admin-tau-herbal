import {useMemo} from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {AlertTriangle, ArrowRight, Database, Plus} from 'lucide-react';
import {
  formatDateShort,
  formatIDR,
  formatIDRCompact,
  formatNumber,
  formatTimestamp,
  platformLabel,
  statusLabel,
} from '../lib/format';
import type {
  Expense,
  IntegrationLog,
  NavTab,
  Order,
  Product,
} from '../types/models';

interface OverviewViewProps {
  products: Product[];
  orders: Order[];
  expenses: Expense[];
  logs: IntegrationLog[];
  seeding: boolean;
  onSeedSample: () => void;
  onNavigate: (tab: NavTab) => void;
  onOpenNewOrder: () => void;
}

export function OverviewView({
  products,
  orders,
  expenses,
  logs,
  seeding,
  onSeedSample,
  onNavigate,
  onOpenNewOrder,
}: OverviewViewProps) {
  const stats = useMemo(() => {
    const activeOrders = orders.filter(
      (o) => !['cancelled', 'returned'].includes(o.status),
    );
    const grossRevenue = activeOrders.reduce((acc, o) => acc + o.grossAmount, 0);
    const netSettlement = activeOrders.reduce((acc, o) => acc + o.netRevenue, 0);
    const grossProfit = activeOrders.reduce((acc, o) => acc + o.netProfit, 0);
    const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0);
    const netProfit = grossProfit - totalExpenses;
    const marginPct = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0;

    const lowStock = products.filter((p) => p.stock <= p.minStock);
    const outOfStock = products.filter((p) => p.stock === 0);

    const byPlatform = {
      shopee: {orders: 0, gross: 0, profit: 0},
      tiktok: {orders: 0, gross: 0, profit: 0},
      manual: {orders: 0, gross: 0, profit: 0},
    };
    for (const o of activeOrders) {
      byPlatform[o.platform].orders += 1;
      byPlatform[o.platform].gross += o.grossAmount;
      byPlatform[o.platform].profit += o.netProfit;
    }

    const platformChart = [
      {
        platform: 'Shopee',
        omzet: byPlatform.shopee.gross,
        laba: byPlatform.shopee.profit,
      },
      {
        platform: 'TikTok Shop',
        omzet: byPlatform.tiktok.gross,
        laba: byPlatform.tiktok.profit,
      },
      {
        platform: 'Manual',
        omzet: byPlatform.manual.gross,
        laba: byPlatform.manual.profit,
      },
    ];

    const dailyMap = new Map<string, {date: string; shopee: number; tiktok: number}>();
    for (const o of activeOrders) {
      const existing = dailyMap.get(o.orderDate) ?? {
        date: o.orderDate,
        shopee: 0,
        tiktok: 0,
      };
      if (o.platform === 'shopee') existing.shopee += o.grossAmount;
      if (o.platform === 'tiktok') existing.tiktok += o.grossAmount;
      dailyMap.set(o.orderDate, existing);
    }
    const dailyChart = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7)
      .map((item) => ({
        ...item,
        label: formatDateShort(item.date).replace(/\s\d{4}$/, ''),
      }));

    return {
      activeCount: activeOrders.length,
      returnCount: orders.filter((o) => o.status === 'returned').length,
      cancelCount: orders.filter((o) => o.status === 'cancelled').length,
      grossRevenue,
      netSettlement,
      totalExpenses,
      netProfit,
      marginPct,
      lowStock,
      outOfStock,
      platformChart,
      dailyChart,
      byPlatform,
    };
  }, [products, orders, expenses]);

  const isEmpty = products.length === 0 && orders.length === 0;

  if (isEmpty) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700">
          <Database className="h-5 w-5" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">
          Ruang Kerja Toko Siap Digunakan
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
          Belum ada produk atau pesanan tercatat. Anda bisa memuat contoh data Shopee & TikTok Shop
          untuk langsung mencoba potong stok otomatis dan laporan laba rugi, atau mulai menambahkan
          SKU produk sendiri.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onSeedSample}
            disabled={seeding}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
          >
            {seeding ? 'Memuat Data...' : 'Muat Data Contoh'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Produk Pertama
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Omzet Kotor Aktif</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatIDR(stats.grossRevenue)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {formatNumber(stats.activeCount)} pesanan aktif · {stats.returnCount} retur
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Pendapatan Bersih (Settlement)</p>
          <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {formatIDR(stats.netSettlement)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Setelah potongan admin, afiliasi & voucher
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Laba Bersih (Setelah Iklan)</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${
              stats.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatIDR(stats.netProfit)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Margin bersih {stats.marginPct.toFixed(1)}% · Beban {formatIDRCompact(stats.totalExpenses)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Kesehatan Stok Gudang</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${
              stats.lowStock.length > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {formatNumber(products.length)} SKU
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {stats.lowStock.length} stok menipis · {stats.outOfStock.length} habis
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Tren Omzet Harian per Platform
              </h2>
              <p className="text-xs text-slate-500">
                Perbandingan 7 hari aktif terakhir (Shopee vs TikTok Shop)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
            >
              Lihat Laporan
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            {stats.dailyChart.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">
                Belum ada pesanan aktif untuk ditampilkan.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.dailyChart} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{fontSize: 12, fill: '#64748b'}}
                    axisLine={{stroke: '#e2e8f0'}}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatIDRCompact(Number(v))}
                    tick={{fontSize: 11, fill: '#64748b'}}
                    axisLine={false}
                    tickLine={false}
                    width={72}
                  />
                  <Tooltip
                    formatter={(val, name) => [
                      formatIDR(Number(val)),
                      name === 'shopee' ? 'Shopee' : 'TikTok Shop',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="shopee" name="shopee" fill="#ea580c" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="tiktok" name="tiktok" fill="#0f172a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Omzet vs Laba Kotor</h2>
              <p className="text-xs text-slate-500">Akumulasi sebelum biaya iklan & operasional</p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.platformChart} barGap={8}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="platform"
                  tick={{fontSize: 12, fill: '#64748b'}}
                  axisLine={{stroke: '#e2e8f0'}}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatIDRCompact(Number(v))}
                  tick={{fontSize: 11, fill: '#64748b'}}
                  axisLine={false}
                  tickLine={false}
                  width={72}
                />
                <Tooltip
                  formatter={(val, name) => [
                    formatIDR(Number(val)),
                    name === 'omzet' ? 'Omzet Kotor' : 'Laba Kotor',
                  ]}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="omzet" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="laba" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">Pesanan Masuk Terbaru</h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onOpenNewOrder}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                + Catat Pesanan
              </button>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                Semua
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Pesanan</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-5 py-3 text-right">Laba Bersih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.slice(0, 6).map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="font-mono text-xs font-medium text-slate-900">
                        {order.orderSn}
                      </p>
                      <p className="text-xs text-slate-500">
                        {statusLabel(order.status)} · {formatDateShort(order.orderDate)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {platformLabel(order.platform)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {order.sku}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-900 tabular-nums">
                      {order.quantity}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap ${
                        ['cancelled', 'returned'].includes(order.status)
                          ? 'text-slate-400 line-through'
                          : order.netProfit >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {formatIDR(order.netProfit)}
                    </td>
                  </tr>
                ))}
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-500">
                      Belum ada pesanan masuk.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <h2 className="text-sm font-semibold text-slate-900">Peringatan Stok Menipis</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                Kelola Stok
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {stats.lowStock.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-slate-500">
                  Semua SKU berada di atas batas minimum stok.
                </p>
              ) : (
                stats.lowStock.slice(0, 4).map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-4 px-5 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{p.name}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {p.sku} · min. {p.minStock}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${
                        p.stock === 0 ? 'text-rose-700' : 'text-amber-700'
                      }`}
                    >
                      {p.stock} pcs
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-900">Aktivitas Sinkronisasi</h2>
              <button
                type="button"
                onClick={() => onNavigate('api_design')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                Arsitektur API
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-slate-500">
                  Belum ada log sinkronisasi tercatat.
                </p>
              ) : (
                logs.slice(0, 4).map((log) => (
                  <div key={log.id} className="px-5 py-3">
                    <p className="text-xs leading-relaxed text-slate-800">{log.summary}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {platformLabel(log.platform)} · {formatTimestamp(log.createdAt)}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
