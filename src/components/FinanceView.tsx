import {useMemo, useState, type FormEvent} from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {Download, Plus, Trash2} from 'lucide-react';
import {createExpense, deleteExpenseDoc} from '../lib/firestoreService';
import {
  downloadCSV,
  expenseCategoryLabel,
  formatDateShort,
  formatIDR,
  formatIDRCompact,
  platformLabel,
  todayISO,
} from '../lib/format';
import type {Expense, ExpenseCategory, Order, Platform} from '../types/models';

interface FinanceViewProps {
  workspaceId: string;
  ownerId: string;
  orders: Order[];
  expenses: Expense[];
  onNotice: (msg: string, tone?: 'success' | 'error') => void;
}

type PeriodKey = 'today' | '7d' | '30d' | 'all';

function isWithinPeriod(isoDate: string, period: PeriodKey): boolean {
  if (period === 'all') return true;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = isoDate.split('-').map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1);
  const diffDays = Math.floor((today.getTime() - target.getTime()) / 86_400_000);
  if (period === 'today') return diffDays === 0;
  if (period === '7d') return diffDays >= 0 && diffDays < 7;
  if (period === '30d') return diffDays >= 0 && diffDays < 30;
  return true;
}

export function FinanceView({
  workspaceId,
  ownerId,
  orders,
  expenses,
  onNotice,
}: FinanceViewProps) {
  const [period, setPeriod] = useState<PeriodKey>('30d');
  const [cat, setCat] = useState<ExpenseCategory>('ads_shopee');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [savingExpense, setSavingExpense] = useState(false);

  const report = useMemo(() => {
    const activeOrders = orders.filter(
      (o) => !['cancelled', 'returned'].includes(o.status) && isWithinPeriod(o.orderDate, period),
    );
    const periodExpenses = expenses.filter((e) => isWithinPeriod(e.expenseDate, period));

    const gross = activeOrders.reduce((s, o) => s + o.grossAmount, 0);
    const platformFees = activeOrders.reduce((s, o) => s + o.platformFee, 0);
    const affiliateFees = activeOrders.reduce((s, o) => s + o.affiliateFee, 0);
    const vouchers = activeOrders.reduce((s, o) => s + o.voucherDiscount, 0);
    const shipping = activeOrders.reduce((s, o) => s + o.shippingSubsidy, 0);
    const netSettlement = gross - platformFees - affiliateFees - vouchers - shipping;
    const cogs = activeOrders.reduce((s, o) => s + o.quantity * o.unitCost, 0);
    const grossProfit = netSettlement - cogs;
    const totalExpenses = periodExpenses.reduce((s, e) => s + e.amount, 0);
    const netProfit = grossProfit - totalExpenses;
    const netMargin = gross > 0 ? (netProfit / gross) * 100 : 0;

    const expenseByCat: Record<ExpenseCategory, number> = {
      ads_shopee: 0,
      ads_tiktok: 0,
      packing: 0,
      operational: 0,
      other: 0,
    };
    for (const e of periodExpenses) {
      expenseByCat[e.category] += e.amount;
    }

    const platforms: Platform[] = ['shopee', 'tiktok', 'manual'];
    const breakdown = platforms.map((p) => {
      const list = activeOrders.filter((o) => o.platform === p);
      const pGross = list.reduce((s, o) => s + o.grossAmount, 0);
      const pFees = list.reduce(
        (s, o) => s + o.platformFee + o.affiliateFee + o.voucherDiscount + o.shippingSubsidy,
        0,
      );
      const pCogs = list.reduce((s, o) => s + o.quantity * o.unitCost, 0);
      const pAds =
        p === 'shopee' ? expenseByCat.ads_shopee : p === 'tiktok' ? expenseByCat.ads_tiktok : 0;
      const pNet = pGross - pFees - pCogs - pAds;
      return {
        platform: p,
        label: platformLabel(p),
        orders: list.length,
        gross: pGross,
        fees: pFees,
        cogs: pCogs,
        ads: pAds,
        net: pNet,
      };
    });

    return {
      orderCount: activeOrders.length,
      gross,
      platformFees,
      affiliateFees,
      vouchers,
      shipping,
      netSettlement,
      cogs,
      grossProfit,
      totalExpenses,
      netProfit,
      netMargin,
      expenseByCat,
      periodExpenses,
      breakdown,
    };
  }, [orders, expenses, period]);

  async function handleAddExpense(e: FormEvent) {
    e.preventDefault();
    const num = Number(amount);
    if (!title.trim() || !Number.isFinite(num) || num <= 0) {
      onNotice('Isi judul dan nominal biaya lebih dari 0.', 'error');
      return;
    }
    setSavingExpense(true);
    try {
      await createExpense(workspaceId, ownerId, {
        category: cat,
        title,
        amount: num,
        expenseDate,
      });
      setTitle('');
      setAmount('');
      onNotice('Biaya operasional tercatat dan laporan laba rugi otomatis diperbarui.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Gagal menyimpan biaya.', 'error');
    } finally {
      setSavingExpense(false);
    }
  }

  function handleExportPnL() {
    downloadCSV(
      `niagasync-laba-rugi-${period}-${todayISO()}.csv`,
      ['Komponen Laporan Keuangan', 'Nominal (IDR)'],
      [
        ['Omzet Kotor', report.gross],
        ['Potongan Biaya Admin Marketplace', -report.platformFees],
        ['Komisi Afiliasi', -report.affiliateFees],
        ['Voucher Toko', -report.vouchers],
        ['Subsidi Ongkir', -report.shipping],
        ['Pendapatan Bersih (Settlement)', report.netSettlement],
        ['HPP Produk Terjual (COGS)', -report.cogs],
        ['Laba Kotor', report.grossProfit],
        ['Iklan Shopee Ads', -report.expenseByCat.ads_shopee],
        ['Iklan TikTok Ads', -report.expenseByCat.ads_tiktok],
        ['Bahan Packing', -report.expenseByCat.packing],
        ['Operasional & Gaji', -report.expenseByCat.operational],
        ['Biaya Lain-lain', -report.expenseByCat.other],
        ['Total Biaya Operasional', -report.totalExpenses],
        ['Laba Bersih Akhir', report.netProfit],
      ],
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {(
            [
              ['today', 'Hari Ini'],
              ['7d', '7 Hari'],
              ['30d', '30 Hari'],
              ['all', 'Semua'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                period === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleExportPnL}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" />
          Export Laba Rugi (CSV)
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Laporan Laba Rugi Otomatis (P&L)
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              Dihitung real-time dari {report.orderCount} pesanan aktif & {report.periodExpenses.length}{' '}
              catatan biaya
            </p>
          </div>
          <div className="divide-y divide-slate-100 px-5 py-2 text-sm">
            <div className="flex items-center justify-between py-3">
              <span className="font-medium text-slate-900">Omzet Kotor (Gross Sales)</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatIDR(report.gross)}
              </span>
            </div>
            <div className="space-y-1.5 py-3 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Potongan Biaya Admin Marketplace</span>
                <span className="font-mono tabular-nums">-{formatIDR(report.platformFees)}</span>
              </div>
              <div className="flex justify-between">
                <span>Komisi Afiliasi (Kreator)</span>
                <span className="font-mono tabular-nums">-{formatIDR(report.affiliateFees)}</span>
              </div>
              <div className="flex justify-between">
                <span>Voucher Toko</span>
                <span className="font-mono tabular-nums">-{formatIDR(report.vouchers)}</span>
              </div>
              <div className="flex justify-between">
                <span>Subsidi Ongkir</span>
                <span className="font-mono tabular-nums">-{formatIDR(report.shipping)}</span>
              </div>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="font-medium text-slate-800">Pendapatan Bersih (Settlement)</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatIDR(report.netSettlement)}
              </span>
            </div>
            <div className="flex items-center justify-between py-3 text-xs text-slate-600">
              <span>Harga Pokok Penjualan (HPP Produk Terjual)</span>
              <span className="font-mono tabular-nums">-{formatIDR(report.cogs)}</span>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="font-medium text-slate-800">Laba Kotor (Gross Profit)</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatIDR(report.grossProfit)}
              </span>
            </div>
            <div className="space-y-1.5 py-3 text-xs text-slate-600">
              {(Object.keys(report.expenseByCat) as ExpenseCategory[]).map((k) => (
                <div key={k} className="flex justify-between">
                  <span>{expenseCategoryLabel(k)}</span>
                  <span className="font-mono tabular-nums">
                    -{formatIDR(report.expenseByCat[k])}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between py-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">Laba Bersih (Net Profit)</p>
                <p className="text-xs text-slate-500 tabular-nums">
                  Margin bersih: {report.netMargin.toFixed(1)}%
                </p>
              </div>
              <span
                className={`font-mono text-xl font-bold tabular-nums ${
                  report.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatIDR(report.netProfit)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-1 text-sm font-semibold text-slate-900">
              Profitabilitas per Platform
            </h2>
            <p className="mb-4 text-xs text-slate-500">
              Setelah potongan fee, HPP, dan alokasi biaya iklan per kanal
            </p>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.breakdown} barGap={6}>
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
                    width={68}
                  />
                  <Tooltip
                    formatter={(val, name) => [
                      formatIDR(Number(val)),
                      name === 'gross' ? 'Omzet Kotor' : 'Laba Bersih',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="gross" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="net" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Catat Biaya Iklan / Operasional
            </h2>
            <form onSubmit={(e) => void handleAddExpense(e)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  aria-label="Kategori biaya"
                  value={cat}
                  onChange={(e) => setCat(e.target.value as ExpenseCategory)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                >
                  <option value="ads_shopee">Iklan Shopee Ads</option>
                  <option value="ads_tiktok">Iklan TikTok Ads</option>
                  <option value="packing">Bahan Packing</option>
                  <option value="operational">Operasional & Gaji</option>
                  <option value="other">Lain-lain</option>
                </select>
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-800"
                />
              </div>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="cth: Lakban & polymailer 100 pcs"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Nominal (Rp)"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums"
                />
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">Rincian Biaya Periode Ini</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="px-5 py-3">Tanggal</th>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3">Keterangan</th>
                <th className="px-4 py-3 text-right">Nominal</th>
                <th className="px-5 py-3 text-right">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.periodExpenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">
                    {formatDateShort(exp.expenseDate)}
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                    {expenseCategoryLabel(exp.category)}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-900">{exp.title}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-rose-700 tabular-nums whitespace-nowrap">
                    -{formatIDR(exp.amount)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => void deleteExpenseDoc(workspaceId, exp.id)}
                      aria-label={`Hapus biaya ${exp.title}`}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {report.periodExpenses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-500">
                    Belum ada biaya iklan atau operasional pada periode ini.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
