import {useEffect, useState} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Webhook,
  X,
} from 'lucide-react';
import {ApiDesignView} from './components/ApiDesignView';
import {AuthGate} from './components/AuthGate';
import {ErrorBoundary} from './components/ErrorBoundary';
import {FinanceView} from './components/FinanceView';
import {InventoryView} from './components/InventoryView';
import {OrdersView} from './components/OrdersView';
import {OverviewView} from './components/OverviewView';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './lib/firebase';
import {ensureWorkspace, seedSampleStoreData} from './lib/firestoreService';
import type {
  Expense,
  IntegrationLog,
  NavTab,
  Order,
  Product,
  StockMovement,
  Workspace,
} from './types/models';

const NAV_ITEMS: {id: NavTab; label: string; icon: typeof LayoutDashboard}[] = [
  {id: 'overview', label: 'Ringkasan', icon: LayoutDashboard},
  {id: 'orders', label: 'Pesanan', icon: ClipboardList},
  {id: 'inventory', label: 'Stok Real-Time', icon: Boxes},
  {id: 'finance', label: 'Laporan Keuangan', icon: BarChart3},
  {id: 'api_design', label: 'Integrasi API', icon: Webhook},
];

const TAB_TITLES: Record<NavTab, {title: string; subtitle: string}> = {
  overview: {
    title: 'Ringkasan Penjualan',
    subtitle: 'Pantau omzet, laba bersih, dan kesehatan stok lintas Shopee & TikTok Shop.',
  },
  orders: {
    title: 'Pesanan Terpadu',
    subtitle: 'Input, import CSV, dan kelola status pesanan dengan pembaruan stok otomatis.',
  },
  inventory: {
    title: 'Stok Real-Time & Produk',
    subtitle: 'Master SKU gudang beserta riwayat audit pergerakan stok setiap transaksi.',
  },
  finance: {
    title: 'Laporan Keuangan Otomatis',
    subtitle: 'Laporan Laba Rugi (P&L) real-time dari penjualan, potongan platform, HPP, dan iklan.',
  },
  api_design: {
    title: 'Rancangan Integrasi API',
    subtitle: 'Arsitektur konektor Shopee Open Platform v2 & TikTok Shop API dengan simulasi webhook.',
  },
};

function DashboardApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [logs, setLogs] = useState<IntegrationLog[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [notice, setNotice] = useState<{msg: string; tone: 'success' | 'error'} | null>(null);

  function pushNotice(msg: string, tone: 'success' | 'error' = 'success') {
    setNotice({msg, tone});
  }

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setWorkspaceId(null);
      setWorkspace(null);
      setProducts([]);
      setOrders([]);
      setMovements([]);
      setExpenses([]);
      setLogs([]);
      return;
    }

    let cancelled = false;
    setDataLoading(true);
    void ensureWorkspace(user.uid, user.displayName || user.email || 'Toko')
      .then((wsId) => {
        if (!cancelled) {
          setWorkspaceId(wsId);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          pushNotice(err instanceof Error ? err.message : 'Gagal memuat ruang kerja.', 'error');
          setDataLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !workspaceId) return;
    const uid = user.uid;

    const unsubWs = onSnapshot(
      doc(db, 'workspaces', workspaceId),
      (snap) => {
        if (snap.exists()) {
          setWorkspace({id: snap.id, ...(snap.data() as Omit<Workspace, 'id'>)});
        }
        setDataLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `workspaces/${workspaceId}`),
    );

    const unsubProducts = onSnapshot(
      query(
        collection(db, 'workspaces', workspaceId, 'products'),
        where('ownerId', '==', uid),
        limit(100),
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({id: d.id, ...(d.data() as Omit<Product, 'id'>)}))
          .sort((a, b) => a.sku.localeCompare(b.sku));
        setProducts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `workspaces/${workspaceId}/products`),
    );

    const unsubOrders = onSnapshot(
      query(
        collection(db, 'workspaces', workspaceId, 'orders'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(100),
      ),
      (snap) => {
        setOrders(snap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<Order, 'id'>)})));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `workspaces/${workspaceId}/orders`),
    );

    const unsubMovements = onSnapshot(
      query(
        collection(db, 'workspaces', workspaceId, 'stockMovements'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(100),
      ),
      (snap) => {
        setMovements(
          snap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<StockMovement, 'id'>)})),
        );
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `workspaces/${workspaceId}/stockMovements`),
    );

    const unsubExpenses = onSnapshot(
      query(
        collection(db, 'workspaces', workspaceId, 'expenses'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(100),
      ),
      (snap) => {
        setExpenses(snap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<Expense, 'id'>)})));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `workspaces/${workspaceId}/expenses`),
    );

    const unsubLogs = onSnapshot(
      query(
        collection(db, 'workspaces', workspaceId, 'integrationLogs'),
        where('ownerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(40),
      ),
      (snap) => {
        setLogs(snap.docs.map((d) => ({id: d.id, ...(d.data() as Omit<IntegrationLog, 'id'>)})));
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `workspaces/${workspaceId}/integrationLogs`),
    );

    return () => {
      unsubWs();
      unsubProducts();
      unsubOrders();
      unsubMovements();
      unsubExpenses();
      unsubLogs();
    };
  }, [authReady, user, workspaceId]);

  async function handleSignIn() {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as {code?: string})?.code;
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Jendela login ditutup sebelum selesai.');
      } else {
        setAuthError('Tidak dapat masuk dengan Google. Silakan coba lagi.');
      }
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSeedSample() {
    if (!workspace || !user) return;
    setSeeding(true);
    try {
      await seedSampleStoreData(workspace.id, user.uid, workspace);
      pushNotice('Contoh data 4 produk, 4 pesanan, dan 2 biaya iklan berhasil dimuat.');
    } catch (err) {
      pushNotice(err instanceof Error ? err.message : 'Gagal memuat contoh data.', 'error');
    } finally {
      setSeeding(false);
    }
  }

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Menyiapkan ruang kerja NiagaSync...
      </div>
    );
  }

  if (!user) {
    return <AuthGate loading={authBusy} error={authError} onSignIn={() => void handleSignIn()} />;
  }

  const headerMeta = TAB_TITLES[activeTab];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-100 px-5 py-4">
          <span className="text-lg font-bold tracking-tight text-slate-900">NiagaSync</span>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <p className="truncate text-xs font-semibold text-slate-900">
            {workspace?.name || 'Toko Utama'}
          </p>
          <p className="truncate text-xs text-slate-500">{user.email}</p>
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <span className="text-lg font-bold tracking-tight text-slate-900">NiagaSync</span>
              <button
                type="button"
                aria-label="Tutup menu"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-100 p-4">
              <p className="truncate text-xs text-slate-500">{user.email}</p>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-3.5 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-700 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-slate-900">
                {headerMeta.title}
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">
                {headerMeta.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab('orders');
              setShowOrderModal(true);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Pesanan Baru
          </button>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-5 lg:p-8">
          {notice ? (
            <div
              className={`mb-5 flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
                notice.tone === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              <span className="flex items-center gap-2">
                {notice.tone === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : null}
                {notice.msg}
              </span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Tutup notifikasi"
                className="shrink-0 opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {dataLoading || !workspace ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
              <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
            </div>
          ) : activeTab === 'overview' ? (
            <OverviewView
              products={products}
              orders={orders}
              expenses={expenses}
              logs={logs}
              seeding={seeding}
              onSeedSample={() => void handleSeedSample()}
              onNavigate={setActiveTab}
              onOpenNewOrder={() => {
                setActiveTab('orders');
                setShowOrderModal(true);
              }}
            />
          ) : activeTab === 'orders' ? (
            <OrdersView
              workspace={workspace}
              ownerId={user.uid}
              products={products}
              orders={orders}
              showCreateModal={showOrderModal}
              onCloseCreateModal={() => setShowOrderModal(false)}
              onOpenCreateModal={() => setShowOrderModal(true)}
              onNotice={pushNotice}
            />
          ) : activeTab === 'inventory' ? (
            <InventoryView
              workspaceId={workspace.id}
              ownerId={user.uid}
              products={products}
              movements={movements}
              onNotice={pushNotice}
            />
          ) : activeTab === 'finance' ? (
            <FinanceView
              workspaceId={workspace.id}
              ownerId={user.uid}
              orders={orders}
              expenses={expenses}
              onNotice={pushNotice}
            />
          ) : (
            <ApiDesignView
              workspace={workspace}
              ownerId={user.uid}
              products={products}
              logs={logs}
              onNotice={pushNotice}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardApp />
    </ErrorBoundary>
  );
}
