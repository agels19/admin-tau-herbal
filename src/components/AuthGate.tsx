import {ArrowRight, BarChart3, Layers, RefreshCw, ShieldCheck} from 'lucide-react';

interface AuthGateProps {
  loading: boolean;
  error: string | null;
  onSignIn: () => void;
}

export function AuthGate({loading, error, onSignIn}: AuthGateProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            NiagaSync
          </span>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <a href="#ringkasan" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Ringkasan
            </a>
            <a href="#stok" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Stok Real-Time
            </a>
            <a href="#keuangan" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Laporan Laba Rugi
            </a>
            <a href="#arsitektur" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0">
              Arsitektur API
            </a>
          </nav>
          <button
            type="button"
            onClick={onSignIn}
            disabled={loading}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {loading ? 'Memproses...' : 'Masuk Admin'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid items-stretch gap-12 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="mb-4 text-sm font-medium text-slate-500">
              Shopee Open Platform v2 · TikTok Shop Open API
            </p>
            <h1 className="mb-5 text-balance text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
              Satu ruang kerja admin untuk pesanan, stok real-time, dan laporan laba rugi.
            </h1>
            <p className="mb-8 max-w-xl text-base leading-relaxed text-slate-600">
              Satukan penjualan Shopee dan TikTok Shop ke dalam satu database terstruktur. Setiap
              pesanan masuk otomatis memotong stok gudang, menghitung potongan biaya marketplace,
              dan memperbarui laporan keuangan bersih secara instan.
            </p>

            {error ? (
              <div className="mb-6 max-w-xl rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {error}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onSignIn}
                disabled={loading}
                className="inline-flex items-center gap-2.5 rounded-lg bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap"
              >
                {loading ? 'Membuka Akun Google...' : 'Masuk dengan Google'}
                <ArrowRight className="h-4 w-4" />
              </button>
              <span className="text-xs text-slate-500">
                Akses aman menggunakan akun Google terverifikasi
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
              <div>
                <h2 className="mb-1 text-sm font-semibold text-slate-900">
                  Alur Kerja Otomatis
                </h2>
                <p className="mb-6 text-xs text-slate-500">
                  Semua perubahan stok dan keuangan diproses secara atomik.
                </p>

                <div className="space-y-5">
                  <div className="flex gap-3.5 border-b border-slate-100 pb-4">
                    <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
                    <div>
                      <p className="text-sm font-medium text-slate-900">Webhook Shopee & TikTok Shop</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        Normalisasi payload API v2 dan v202309 dengan verifikasi HMAC-SHA256.
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3.5 border-b border-slate-100 pb-4">
                    <Layers className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
                    <div>
                      <p className="text-sm font-medium text-slate-900">Potong & Retur Stok Real-Time</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        Stok berkurang saat pesanan masuk dan otomatis kembali bila batal atau retur.
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3.5 border-b border-slate-100 pb-4">
                    <BarChart3 className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
                    <div>
                      <p className="text-sm font-medium text-slate-900">Laporan Laba Rugi Otomatis</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        Rekap omzet kotor, biaya admin, komisi afiliasi, iklan, dan HPP menjadi profit bersih.
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-3.5">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
                    <div>
                      <p className="text-sm font-medium text-slate-900">Isolasi Data Per Toko</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        Setiap workspace dan riwayat audit terlindungi aturan keamanan per pemilik akun.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <section
          id="ringkasan"
          className="mt-16 grid gap-6 border-t border-slate-200 pt-10 md:grid-cols-3"
        >
          <div id="stok">
            <h3 className="text-sm font-semibold text-slate-900">Master SKU Terpusat</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Hubungkan kode SKU gudang dengan Item ID Shopee dan Product ID TikTok Shop agar stok
              tetap akurat lintas kanal.
            </p>
          </div>
          <div id="keuangan">
            <h3 className="text-sm font-semibold text-slate-900">Rekap Biaya Marketplace</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Catat potongan komisi platform, afiliasi, voucher toko, subsidi ongkir, serta iklan
              untuk mengetahui margin sebenarnya.
            </p>
          </div>
          <div id="arsitektur">
            <h3 className="text-sm font-semibold text-slate-900">Blueprint API Siap Pakai</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Dilengkapi dokumentasi endpoint, simulasi webhook end-to-end, dan route server
              verifikasi tanda tangan HMAC-SHA256.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
