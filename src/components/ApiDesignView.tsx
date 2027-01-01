import {useEffect, useState, type FormEvent} from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Play,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {createOrderAtomic, updateWorkspaceSettings} from '../lib/firestoreService';
import {formatIDR, formatTimestamp, platformLabel} from '../lib/format';
import type {
  IntegrationLog,
  IntegrationStatusResponse,
  Product,
  Workspace,
} from '../types/models';

interface ApiDesignViewProps {
  workspace: Workspace;
  ownerId: string;
  products: Product[];
  logs: IntegrationLog[];
  onNotice: (msg: string, tone?: 'success' | 'error') => void;
}

const SHOPEE_CODE = `import crypto from 'node:crypto';

export function signShopeeRequest(
  partnerId: string,
  partnerKey: string,
  apiPath: string,
  timestamp: number,
  accessToken: string,
  shopId: string
): string {
  const baseString = \`\${partnerId}\${apiPath}\${timestamp}\${accessToken}\${shopId}\`;
  return crypto
    .createHmac('sha256', partnerKey)
    .update(baseString)
    .digest('hex');
}

export function verifyShopeeWebhook(
  callbackUrl: string,
  rawBody: string,
  providedHmac: string,
  partnerKey: string
): boolean {
  const expected = crypto
    .createHmac('sha256', partnerKey)
    .update(\`\${callbackUrl}|\${rawBody}\`)
    .digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(providedHmac.toLowerCase()),
    Buffer.from(expected.toLowerCase())
  );
}`;

const TIKTOK_CODE = `import crypto from 'node:crypto';

export function signTikTokRequest(
  appSecret: string,
  apiPath: string,
  queryParams: Record<string, string>,
  rawBody: string
): string {
  const sorted = Object.keys(queryParams)
    .filter((k) => k !== 'sign' && k !== 'access_token')
    .sort()
    .map((k) => \`\${k}\${queryParams[k]}\`)
    .join('');

  const payload = \`\${appSecret}\${apiPath}\${sorted}\${rawBody}\${appSecret}\`;
  return crypto
    .createHmac('sha256', appSecret)
    .update(payload)
    .digest('hex');
}

export function verifyTikTokWebhook(
  appKey: string,
  appSecret: string,
  rawBody: string,
  providedSig: string
): boolean {
  const expected = crypto
    .createHmac('sha256', appSecret)
    .update(\`\${appKey}\${rawBody}\`)
    .digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(providedSig.toLowerCase()),
    Buffer.from(expected.toLowerCase())
  );
}`;

export function ApiDesignView({
  workspace,
  ownerId,
  products,
  logs,
  onNotice,
}: ApiDesignViewProps) {
  const [statusData, setStatusData] = useState<IntegrationStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  // Simulator state
  const [simPlatform, setSimPlatform] = useState<'shopee' | 'tiktok'>('shopee');
  const [simProductId, setSimProductId] = useState('');
  const [simQty, setSimQty] = useState(1);
  const [simRunning, setSimRunning] = useState(false);
  const [simOutput, setSimOutput] = useState<string>('');

  // Signature tester state
  const [signResult, setSignResult] = useState<Record<string, unknown> | null>(null);
  const [signingBusy, setSigningBusy] = useState(false);

  // Code snippet tab
  const [codeTab, setCodeTab] = useState<'shopee' | 'tiktok'>('shopee');
  const [copied, setCopied] = useState(false);

  // Workspace fee settings
  const [storeName, setStoreName] = useState(workspace.name);
  const [shopeeShopName, setShopeeShopName] = useState(workspace.shopeeShopName);
  const [tiktokShopName, setTiktokShopName] = useState(workspace.tiktokShopName);
  const [shopeeFeePct, setShopeeFeePct] = useState(workspace.shopeeFeePct);
  const [tiktokFeePct, setTiktokFeePct] = useState(workspace.tiktokFeePct);
  const [affiliateFeePct, setAffiliateFeePct] = useState(workspace.affiliateFeePct);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setStoreName(workspace.name);
    setShopeeShopName(workspace.shopeeShopName);
    setTiktokShopName(workspace.tiktokShopName);
    setShopeeFeePct(workspace.shopeeFeePct);
    setTiktokFeePct(workspace.tiktokFeePct);
    setAffiliateFeePct(workspace.affiliateFeePct);
  }, [workspace]);

  async function fetchStatus() {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/integrations/status');
      if (res.ok) {
        const data = (await res.json()) as IntegrationStatusResponse;
        setStatusData(data);
      }
    } catch {
      // handled silently in preview
    } finally {
      setLoadingStatus(false);
    }
  }

  useEffect(() => {
    void fetchStatus();
  }, []);

  const selectedProduct = products.find((p) => p.id === (simProductId || products[0]?.id));

  async function handleRunWebhookSimulation() {
    if (!selectedProduct) {
      onNotice('Tambahkan produk terlebih dahulu di menu Stok Real-Time.', 'error');
      return;
    }
    setSimRunning(true);
    try {
      const randSn =
        simPlatform === 'shopee'
          ? `SPWH${Date.now().toString().slice(-8)}`
          : `TTSWH${Date.now().toString().slice(-8)}`;
      const gross = simQty * selectedProduct.sellPrice;

      const rawPayload =
        simPlatform === 'shopee'
          ? {
              simulation: true,
              code: 3,
              shop_id: 24881019,
              data: {
                ordersn: randSn,
                status: 'READY_TO_SHIP',
                buyer_username: 'buyer_shopee_sim',
                sku: selectedProduct.sku,
                quantity: simQty,
                unit_price: selectedProduct.sellPrice,
                commission_fee: Math.round((gross * (workspace.shopeeFeePct * 0.6)) / 100),
                service_fee: Math.round((gross * (workspace.shopeeFeePct * 0.4)) / 100),
                voucher_from_seller: 5000,
                shipping_subsidy: 3000,
              },
            }
          : {
              simulation: true,
              type: 1,
              shop_id: '749000111222',
              data: {
                order_id: randSn,
                order_status: 'AWAITING_SHIPMENT',
                buyer_handle: 'tiktok_buyer_sim',
                seller_sku: selectedProduct.sku,
                quantity: simQty,
                sale_price: selectedProduct.sellPrice,
                platform_commission: Math.round((gross * workspace.tiktokFeePct) / 100),
                affiliate_commission: Math.round((gross * workspace.affiliateFeePct) / 100),
                seller_discount: 5000,
                shipping_fee_seller_discount: 3000,
              },
            };

      const endpoint =
        simPlatform === 'shopee' ? '/api/webhooks/shopee' : '/api/webhooks/tiktok';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(rawPayload),
      });
      const json = await resp.json();
      if (!resp.ok || !json.normalizedOrder) {
        throw new Error(json.error || 'Normalisasi webhook gagal.');
      }

      const norm = json.normalizedOrder;
      const stockRes = await createOrderAtomic(workspace.id, ownerId, {
        orderSn: norm.orderSn,
        platform: norm.platform,
        customerLabel: norm.customerLabel,
        productId: selectedProduct.id,
        quantity: norm.quantity,
        unitPrice: norm.unitPrice,
        platformFee: norm.platformFee,
        affiliateFee: norm.affiliateFee,
        voucherDiscount: norm.voucherDiscount,
        shippingSubsidy: norm.shippingSubsidy,
        status: norm.status,
        source: 'webhook_sim',
      });

      setSimOutput(JSON.stringify(json, null, 2));
      onNotice(
        `Webhook ${platformLabel(simPlatform)} berhasil dinormalisasi! Stok ${selectedProduct.sku}: ${stockRes.stockBefore} → ${stockRes.stockAfter} pcs.`,
      );
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Gagal menjalankan simulasi.', 'error');
    } finally {
      setSimRunning(false);
    }
  }

  async function handleTestSignature(target: 'shopee' | 'tiktok') {
    setSigningBusy(true);
    try {
      const endpoint =
        target === 'shopee'
          ? '/api/integrations/shopee/preview-sign'
          : '/api/integrations/tiktok/preview-sign';
      const body =
        target === 'shopee'
          ? {apiPath: '/api/v2/order/get_order_list', shopId: '24881019'}
          : {apiPath: '/order/202309/orders/search', shopCipher: 'TTP_ID_DEMO01'};
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body),
      });
      const json = await resp.json();
      setSignResult(json);
    } catch {
      onNotice('Gagal menguji pembuatan signature HMAC-SHA256.', 'error');
    } finally {
      setSigningBusy(false);
    }
  }

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(codeTab === 'shopee' ? SHOPEE_CODE : TIKTOK_CODE);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard fallback
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updateWorkspaceSettings(workspace.id, {
        name: storeName,
        shopeeConnected: Boolean(statusData?.shopee.configured),
        tiktokConnected: Boolean(statusData?.tiktok.configured),
        shopeeShopName,
        tiktokShopName,
        shopeeFeePct,
        tiktokFeePct,
        affiliateFeePct,
      });
      onNotice('Pengaturan toko dan persentase potongan default disimpan.');
    } catch (err) {
      onNotice(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Architecture Diagram */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-5">
          <h2 className="text-base font-semibold text-slate-900">
            Rancangan Arsitektur Integrasi API Shopee & TikTok Shop
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Alur otomatis pengambilan pesanan (Push Webhook + Scheduled Polling) menuju satu
            database admin dengan pembaruan stok atomik dan laporan keuangan real-time.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-900">1. Marketplace API</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Shopee Open Platform v2 & TikTok Shop API v202309 mengirim event pesanan baru via
              webhook.
            </p>
          </div>
          <div className="flex items-center justify-center md:hidden">
            <ArrowRight className="h-4 w-4 rotate-90 text-slate-400" />
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-900">2. Verifikasi & Auth</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Server Express memvalidasi signature HMAC-SHA256 (<span className="font-mono">timingSafeEqual</span>)
              & refresh OAuth token.
            </p>
          </div>
          <div className="flex items-center justify-center md:hidden">
            <ArrowRight className="h-4 w-4 rotate-90 text-slate-400" />
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-900">3. Layer Normalisasi</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Menyatukan format <span className="font-mono">ordersn</span> / <span className="font-mono">order_id</span>,
              status, fee, dan SKU ke skema tunggal.
            </p>
          </div>
          <div className="flex items-center justify-center md:hidden">
            <ArrowRight className="h-4 w-4 rotate-90 text-slate-400" />
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-900">4. Transaksi Atomik</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Cek duplikasi idempotency key, potong stok SKU di Firestore, dan catat buku besar
              stok.
            </p>
          </div>
          <div className="flex items-center justify-center md:hidden">
            <ArrowRight className="h-4 w-4 rotate-90 text-slate-400" />
          </div>
          <div className="rounded-lg border border-slate-900 bg-slate-900 p-4 text-white">
            <p className="text-xs font-semibold">5. Dashboard & P&L</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Stok real-time, pesanan lintas platform, dan laporan laba rugi bersih otomatis
              terupdate.
            </p>
          </div>
        </div>
      </section>

      {/* Server Env Readiness & Live Webhook Simulator */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-slate-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Status Kredensial Server
                </h3>
              </div>
              <button
                type="button"
                onClick={() => void fetchStatus()}
                disabled={loadingStatus}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
                Periksa
              </button>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              <div className="py-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">Shopee Open Platform v2</span>
                  <span
                    className={`font-medium ${
                      statusData?.shopee.configured ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {statusData?.shopee.configured ? 'Terkonfigurasi' : 'Menunggu Secret'}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-slate-500">
                  Webhook: {statusData?.shopee.webhookPath || '/api/webhooks/shopee'}
                </p>
                {statusData && !statusData.shopee.configured ? (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Env belum diisi: {statusData.shopee.missing.join(', ')}
                  </p>
                ) : null}
              </div>

              <div className="py-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">TikTok Shop API v202309</span>
                  <span
                    className={`font-medium ${
                      statusData?.tiktok.configured ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {statusData?.tiktok.configured ? 'Terkonfigurasi' : 'Menunggu Secret'}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-slate-500">
                  Webhook: {statusData?.tiktok.webhookPath || '/api/webhooks/tiktok'}
                </p>
                {statusData && !statusData.tiktok.configured ? (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Env belum diisi: {statusData.tiktok.missing.join(', ')}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={signingBusy}
                onClick={() => void handleTestSignature('shopee')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Uji Sign Shopee
              </button>
              <button
                type="button"
                disabled={signingBusy}
                onClick={() => void handleTestSignature('tiktok')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Uji Sign TikTok
              </button>
            </div>

            {signResult ? (
              <pre className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700">
                {JSON.stringify(signResult, null, 2)}
              </pre>
            ) : null}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              Pengaturan Tarif Potongan Default
            </h3>
            <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-slate-700">Nama Toko</label>
                <input
                  type="text"
                  required
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Nama Toko Shopee</label>
                  <input
                    type="text"
                    value={shopeeShopName}
                    onChange={(e) => setShopeeShopName(e.target.value)}
                    placeholder="opsional"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Nama Toko TikTok</label>
                  <input
                    type="text"
                    value={tiktokShopName}
                    onChange={(e) => setTiktokShopName(e.target.value)}
                    placeholder="opsional"
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Fee Shopee %</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={50}
                    value={shopeeFeePct}
                    onChange={(e) => setShopeeFeePct(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Fee TikTok %</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={50}
                    value={tiktokFeePct}
                    onChange={(e) => setTiktokFeePct(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium text-slate-700">Afiliasi %</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={50}
                    value={affiliateFeePct}
                    onChange={(e) => setAffiliateFeePct(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs tabular-nums"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingSettings}
                className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Toko'}
              </button>
            </form>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Simulasi Webhook Pesanan Real-Time (End-to-End)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Kirim payload mentah ala Shopee/TikTok Shop ke server <span className="font-mono">/api/webhooks</span>.
              Sistem akan menormalisasi field, memotong stok SKU secara real-time di database, dan
              memperbarui laporan laba rugi secara otomatis.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Platform</label>
              <select
                value={simPlatform}
                onChange={(e) => setSimPlatform(e.target.value as 'shopee' | 'tiktok')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
              >
                <option value="shopee">Shopee Webhook</option>
                <option value="tiktok">TikTok Shop Webhook</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Produk SKU</label>
              <select
                value={selectedProduct?.id ?? ''}
                onChange={(e) => setSimProductId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
              >
                {products.length === 0 ? (
                  <option value="">Belum ada SKU</option>
                ) : (
                  products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} (Stok: {p.stock})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Qty</label>
              <input
                type="number"
                min={1}
                max={20}
                value={simQty}
                onChange={(e) => setSimQty(Math.max(1, Number(e.target.value) || 1))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
            <div className="text-slate-600">
              {selectedProduct ? (
                <span>
                  Target: <strong className="font-mono text-slate-900">{selectedProduct.sku}</strong> ·
                  Harga {formatIDR(selectedProduct.sellPrice)} · Stok{' '}
                  <strong className="font-mono text-slate-900 tabular-nums">
                    {selectedProduct.stock} → {selectedProduct.stock - simQty}
                  </strong>
                </span>
              ) : (
                'Tambahkan minimal 1 produk SKU untuk menjalankan simulasi webhook.'
              )}
            </div>
            <button
              type="button"
              disabled={simRunning || !selectedProduct}
              onClick={() => void handleRunWebhookSimulation()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              {simRunning ? 'Memproses...' : 'Kirim Webhook & Update Stok'}
            </button>
          </div>

          {simOutput ? (
            <div className="mt-4">
              <p className="mb-1.5 text-xs font-medium text-slate-700">
                Hasil Normalisasi Server ({simPlatform === 'shopee' ? '/api/webhooks/shopee' : '/api/webhooks/tiktok'})
              </p>
              <pre className="max-h-56 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
                {simOutput}
              </pre>
            </div>
          ) : null}

          <div className="mt-5 border-t border-slate-100 pt-4">
            <h4 className="mb-2 text-xs font-semibold text-slate-900">Log Sinkronisasi Terbaru</h4>
            <div className="max-h-44 divide-y divide-slate-100 overflow-y-auto text-xs">
              {logs.length === 0 ? (
                <p className="py-3 text-slate-500">Belum ada aktivitas webhook tercatat.</p>
              ) : (
                logs.slice(0, 6).map((l) => (
                  <div key={l.id} className="flex items-start justify-between gap-3 py-2">
                    <span className="text-slate-700">{l.summary}</span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-400">
                      {formatTimestamp(l.createdAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Endpoint & Field Mapping Specification */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Spesifikasi Endpoint & Pemetaan Skema Terpadu
          </h3>
          <p className="text-xs text-slate-500">
            Referensi mapping field mentah dari Shopee dan TikTok Shop ke dokumen Firestore
            terpadu.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 font-medium text-slate-500">
                <th className="px-5 py-3">Kebutuhan / Field NiagaSync</th>
                <th className="px-4 py-3">Shopee Open Platform v2</th>
                <th className="px-5 py-3">TikTok Shop API v202309+</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900">Ambil Daftar Pesanan</td>
                <td className="px-4 py-3 font-mono text-slate-600">
                  GET /api/v2/order/get_order_list
                </td>
                <td className="px-5 py-3 font-mono text-slate-600">
                  POST /order/202309/orders/search
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900">Detail & Rincian Biaya</td>
                <td className="px-4 py-3 font-mono text-slate-600">
                  GET /api/v2/payment/get_escrow_detail
                </td>
                <td className="px-5 py-3 font-mono text-slate-600">
                  GET /finance/202309/statements
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900">Sinkronisasi Balik Stok</td>
                <td className="px-4 py-3 font-mono text-slate-600">
                  POST /api/v2/product/update_stock
                </td>
                <td className="px-5 py-3 font-mono text-slate-600">
                  POST /product/202309/products/{'{id}'}/inventory/update
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900">orderSn (Idempotency Key)</td>
                <td className="px-4 py-3 font-mono text-slate-600">data.ordersn</td>
                <td className="px-5 py-3 font-mono text-slate-600">data.order_id</td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900">sku (Mapping Gudang)</td>
                <td className="px-4 py-3 font-mono text-slate-600">
                  item_list[].model_sku / item_sku
                </td>
                <td className="px-5 py-3 font-mono text-slate-600">line_items[].seller_sku</td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900">platformFee & affiliateFee</td>
                <td className="px-4 py-3 font-mono text-slate-600">
                  commission_fee + service_fee
                </td>
                <td className="px-5 py-3 font-mono text-slate-600">
                  platform_commission + affiliate_commission
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium text-slate-900">Header Verifikasi Webhook</td>
                <td className="px-4 py-3 font-mono text-slate-600">
                  Authorization (HMAC-SHA256 URL|body)
                </td>
                <td className="px-5 py-3 font-mono text-slate-600">
                  x-tts-signature (HMAC-SHA256 app_key+body)
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Security Checklist + Reference Code */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="mb-3 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Checklist Produksi & Keamanan
            </h3>
          </div>
          <ul className="space-y-3 text-xs leading-relaxed text-slate-600">
            <li>
              <strong className="text-slate-900">Secret hanya di server:</strong> Simpan{' '}
              <span className="font-mono">SHOPEE_PARTNER_KEY</span> dan{' '}
              <span className="font-mono">TIKTOK_APP_SECRET</span> di panel Secrets backend,
              jangan pernah dikirim ke browser.
            </li>
            <li>
              <strong className="text-slate-900">Idempotency anti-dobel:</strong> Gunakan kunci{' '}
              <span className="font-mono">platform:orderSn</span> agar pengiriman ulang webhook
              tidak memotong stok dua kali.
            </li>
            <li>
              <strong className="text-slate-900">OAuth Token Refresh:</strong> Jalankan cron job
              server setiap 3 jam untuk memperpanjang <span className="font-mono">access_token</span>{' '}
              Shopee (masa aktif 4 jam) dan TikTok Shop.
            </li>
            <li>
              <strong className="text-slate-900">Fallback Polling 15 menit:</strong> Kombinasikan
              push webhook dengan polling berkala untuk menangkap pesanan yang mungkin terlewat saat
              gangguan jaringan.
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setCodeTab('shopee')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  codeTab === 'shopee' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Shopee HMAC v2
              </button>
              <button
                type="button"
                onClick={() => setCodeTab('tiktok')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  codeTab === 'tiktok' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                TikTok HMAC v202309
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Disalin' : 'Salin Kode'}
            </button>
          </div>
          <pre className="max-h-72 overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
            {codeTab === 'shopee' ? SHOPEE_CODE : TIKTOK_CODE}
          </pre>
        </div>
      </div>
    </div>
  );
}
