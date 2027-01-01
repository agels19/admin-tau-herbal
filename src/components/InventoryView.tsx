import {useMemo, useState, type FormEvent} from 'react';
import {ArrowUpDown, Edit3, Plus, Search, Trash2, X} from 'lucide-react';
import {
  adjustProductStockAtomic,
  createProduct,
  deleteProductDoc,
  updateProductDetails,
} from '../lib/firestoreService';
import {
  formatIDR,
  formatTimestamp,
  movementTypeLabel,
  platformLabel,
} from '../lib/format';
import type {Product, StockMovement} from '../types/models';

interface InventoryViewProps {
  workspaceId: string;
  ownerId: string;
  products: Product[];
  movements: StockMovement[];
  onNotice: (msg: string, tone?: 'success' | 'error') => void;
}

export function InventoryView({
  workspaceId,
  ownerId,
  products,
  movements,
  onNotice,
}: InventoryViewProps) {
  const [subTab, setSubTab] = useState<'products' | 'movements'>('products');
  const [searchTerm, setSearchTerm] = useState('');

  // Product modal
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Umum');
  const [stock, setStock] = useState(0);
  const [minStock, setMinStock] = useState(10);
  const [costPrice, setCostPrice] = useState(0);
  const [sellPrice, setSellPrice] = useState(0);
  const [shopeeItemId, setShopeeItemId] = useState('');
  const [tiktokProductId, setTiktokProductId] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);

  // Stock adjustment modal
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjustMode, setAdjustMode] = useState<'restock' | 'set_exact'>('restock');
  const [adjustQty, setAdjustQty] = useState(10);
  const [adjustNote, setAdjustNote] = useState('');
  const [savingAdjust, setSavingAdjust] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter(
      (p) =>
        !q ||
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q),
    );
  }, [products, searchTerm]);

  const inventoryValue = useMemo(
    () => products.reduce((sum, p) => sum + p.stock * p.costPrice, 0),
    [products],
  );

  function openNewProduct() {
    setEditingProduct(null);
    setSku('');
    setName('');
    setCategory('Umum');
    setStock(20);
    setMinStock(10);
    setCostPrice(50000);
    setSellPrice(100000);
    setShopeeItemId('');
    setTiktokProductId('');
    setShowProductModal(true);
  }

  function openEditProduct(p: Product) {
    setEditingProduct(p);
    setSku(p.sku);
    setName(p.name);
    setCategory(p.category);
    setStock(p.stock);
    setMinStock(p.minStock);
    setCostPrice(p.costPrice);
    setSellPrice(p.sellPrice);
    setShopeeItemId(p.shopeeItemId);
    setTiktokProductId(p.tiktokProductId);
    setShowProductModal(true);
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    setSavingProduct(true);
    try {
      if (editingProduct) {
        await updateProductDetails(workspaceId, editingProduct.id, {
          sku,
          name,
          category,
          minStock,
          costPrice,
          sellPrice,
          shopeeItemId,
          tiktokProductId,
        });
        onNotice(`Produk ${sku.toUpperCase()} diperbarui.`);
      } else {
        await createProduct(workspaceId, ownerId, {
          sku,
          name,
          category,
          stock,
          minStock,
          costPrice,
          sellPrice,
          shopeeItemId,
          tiktokProductId,
        });
        onNotice(`Produk ${sku.toUpperCase()} ditambahkan ke master stok.`);
      }
      setShowProductModal(false);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Gagal menyimpan produk.', 'error');
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleAdjustStock(e: FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    setSavingAdjust(true);
    try {
      const res = await adjustProductStockAtomic(
        workspaceId,
        ownerId,
        adjustTarget.id,
        adjustMode,
        adjustQty,
        adjustNote,
      );
      onNotice(
        `Stok ${adjustTarget.sku} diperbarui: ${res.before} → ${res.after} pcs.`,
      );
      setAdjustTarget(null);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Gagal memperbarui stok.', 'error');
    } finally {
      setSavingAdjust(false);
    }
  }

  async function handleDeleteProduct(p: Product) {
    try {
      await deleteProductDoc(workspaceId, p.id);
      onNotice(`Produk ${p.sku} dihapus.`);
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Gagal menghapus produk.', 'error');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setSubTab('products')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'products'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Master Produk ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('movements')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'movements'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Riwayat Pergerakan Stok ({movements.length})
          </button>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
            Nilai Modal Stok: <strong className="font-mono text-slate-900">{formatIDR(inventoryValue)}</strong>
          </span>
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah SKU
          </button>
        </div>
      </div>

      {subTab === 'products' ? (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 p-4">
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari kode SKU, nama produk, atau kategori..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">SKU & Nama Produk</th>
                  <th className="px-4 py-3">Mapping API</th>
                  <th className="px-4 py-3 text-right">HPP</th>
                  <th className="px-4 py-3 text-right">Harga Jual</th>
                  <th className="px-4 py-3 text-right">Stok Real-Time</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const isOut = p.stock === 0;
                  const isLow = p.stock > 0 && p.stock <= p.minStock;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3">
                        <p className="text-sm font-medium text-slate-900">{p.name}</p>
                        <p className="font-mono text-xs text-slate-500">
                          {p.sku} · {p.category}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                        <p>SP: {p.shopeeItemId || '-'}</p>
                        <p>TT: {p.tiktokProductId || '-'}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatIDR(p.costPrice)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                        {formatIDR(p.sellPrice)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <p
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            isOut
                              ? 'text-rose-700'
                              : isLow
                                ? 'text-amber-700'
                                : 'text-slate-900'
                          }`}
                        >
                          {p.stock} pcs
                        </p>
                        <p
                          className={`text-[11px] ${
                            isOut
                              ? 'text-rose-600'
                              : isLow
                                ? 'text-amber-600'
                                : 'text-emerald-700'
                          }`}
                        >
                          {isOut ? 'Habis' : isLow ? `Menipis (min. ${p.minStock})` : 'Aman'}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustTarget(p);
                              setAdjustMode('restock');
                              setAdjustQty(10);
                              setAdjustNote('');
                            }}
                            title="Restok / Penyesuaian"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <ArrowUpDown className="h-3 w-3" />
                            Stok
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            aria-label={`Edit ${p.sku}`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProduct(p)}
                            aria-label={`Hapus ${p.sku}`}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center text-sm text-slate-500">
                      Belum ada SKU produk. Klik “Tambah SKU” untuk mulai memantau stok.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Waktu</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Jenis Aktivitas</th>
                  <th className="px-4 py-3">Kanal</th>
                  <th className="px-4 py-3 text-right">Perubahan</th>
                  <th className="px-4 py-3 text-right">Stok</th>
                  <th className="px-5 py-3">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatTimestamp(m.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono text-xs font-semibold text-slate-900">{m.sku}</p>
                      <p className="max-w-[180px] truncate text-[11px] text-slate-500">
                        {m.productName}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {movementTypeLabel(m.type)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {platformLabel(m.platform)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        m.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {m.delta >= 0 ? `+${m.delta}` : m.delta}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap">
                      {m.stockBefore} → {m.stockAfter}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {m.refOrderSn ? (
                        <span className="mr-1 font-mono text-slate-900">{m.refOrderSn} ·</span>
                      ) : null}
                      {m.note}
                    </td>
                  </tr>
                ))}
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-500">
                      Riwayat perubahan stok akan muncul otomatis setiap ada pesanan masuk, retur,
                      atau restok gudang.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showProductModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingProduct ? `Edit SKU ${editingProduct.sku}` : 'Tambah Master Produk'}
              </h2>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                aria-label="Tutup form produk"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveProduct(e)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Kode SKU</label>
                  <input
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value.toUpperCase())}
                    placeholder="KML-WHT-L"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Kategori</label>
                  <input
                    type="text"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Fashion"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Nama Produk</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Kemeja Linen Oversize Putih L"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {!editingProduct ? (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Stok Awal
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={stock}
                      onChange={(e) => setStock(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                    />
                  </div>
                ) : null}
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Batas Minimum Stok
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={minStock}
                    onChange={(e) => setMinStock(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    HPP / Harga Modal (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={costPrice}
                    onChange={(e) => setCostPrice(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Harga Jual (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={sellPrice}
                    onChange={(e) => setSellPrice(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Shopee Item ID (opsional)
                  </label>
                  <input
                    type="text"
                    value={shopeeItemId}
                    onChange={(e) => setShopeeItemId(e.target.value)}
                    placeholder="24881019231"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    TikTok Product ID (opsional)
                  </label>
                  <input
                    type="text"
                    value={tiktokProductId}
                    onChange={(e) => setTiktokProductId(e.target.value)}
                    placeholder="1729481029384"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingProduct ? 'Menyimpan...' : 'Simpan Produk'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {adjustTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Update Stok {adjustTarget.sku}
                </h2>
                <p className="text-xs text-slate-500">
                  Stok saat ini: <strong className="font-mono">{adjustTarget.stock} pcs</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                aria-label="Tutup modal stok"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleAdjustStock(e)} className="space-y-4">
              <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setAdjustMode('restock')}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    adjustMode === 'restock'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Tambah Restok (+)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('set_exact');
                    setAdjustQty(adjustTarget.stock);
                  }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                    adjustMode === 'set_exact'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Opname / Set Nilai
                </button>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  {adjustMode === 'restock' ? 'Jumlah Tambahan (pcs)' : 'Stok Fisik Akhir (pcs)'}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Catatan</label>
                <input
                  type="text"
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="cth: Restok dari supplier batch #12"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAdjust}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingAdjust ? 'Memproses...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
