import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  LIMITS,
  SKU_REGEX,
  type ExpenseCategory,
  type LogEventType,
  type LogPlatform,
  type LogStatus,
  type MovementType,
  type Order,
  type OrderSource,
  type OrderStatus,
  type Platform,
  type Product,
  type Workspace,
} from '../types/models';
import {db, handleFirestoreError, OperationType} from './firebase';
import {todayISO} from './format';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

export function getDefaultWorkspaceId(uid: string): string {
  return `ws_${uid}`.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 120);
}

export function sanitizeOrderSn(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, LIMITS.orderSn);
  return cleaned.length >= 3 ? cleaned : `ORD-${Date.now().toString(36).toUpperCase()}`;
}

export function sanitizeSku(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_\-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, LIMITS.sku);
  if (SKU_REGEX.test(cleaned) && cleaned.length >= 2) {
    return cleaned;
  }
  return `SKU-${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

export async function ensureWorkspace(uid: string, displayName: string): Promise<string> {
  const wsId = getDefaultWorkspaceId(uid);
  const wsRef = doc(db, 'workspaces', wsId);
  try {
    const snap = await getDoc(wsRef);
    if (!snap.exists()) {
      const safeName = (displayName ? `Toko ${displayName.split(' ')[0]}` : 'Toko Utama').slice(
        0,
        LIMITS.workspaceName,
      );
      await setDoc(wsRef, {
        ownerId: uid,
        name: safeName.length >= 2 ? safeName : 'Toko Utama',
        shopeeConnected: false,
        tiktokConnected: false,
        shopeeShopName: '',
        tiktokShopName: '',
        shopeeFeePct: 6.5,
        tiktokFeePct: 5.5,
        affiliateFeePct: 5.0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return wsId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${wsId}`);
  }
}

export async function updateWorkspaceSettings(
  workspaceId: string,
  payload: {
    name: string;
    shopeeConnected: boolean;
    tiktokConnected: boolean;
    shopeeShopName: string;
    tiktokShopName: string;
    shopeeFeePct: number;
    tiktokFeePct: number;
    affiliateFeePct: number;
  },
): Promise<void> {
  const path = `workspaces/${workspaceId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), {
      name: payload.name.trim().slice(0, LIMITS.workspaceName) || 'Toko Utama',
      shopeeConnected: Boolean(payload.shopeeConnected),
      tiktokConnected: Boolean(payload.tiktokConnected),
      shopeeShopName: payload.shopeeShopName.trim().slice(0, LIMITS.shopName),
      tiktokShopName: payload.tiktokShopName.trim().slice(0, LIMITS.shopName),
      shopeeFeePct: Math.max(0, Math.min(50, Number(payload.shopeeFeePct) || 0)),
      tiktokFeePct: Math.max(0, Math.min(50, Number(payload.tiktokFeePct) || 0)),
      affiliateFeePct: Math.max(0, Math.min(50, Number(payload.affiliateFeePct) || 0)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface ProductInput {
  sku: string;
  name: string;
  category: string;
  stock: number;
  minStock: number;
  costPrice: number;
  sellPrice: number;
  shopeeItemId?: string;
  tiktokProductId?: string;
}

export async function createProduct(
  workspaceId: string,
  ownerId: string,
  input: ProductInput,
): Promise<string> {
  const id = makeSafeId('prd');
  const path = `workspaces/${workspaceId}/products/${id}`;
  try {
    const stock = Math.max(0, Math.trunc(Number(input.stock) || 0));
    const minStock = Math.max(0, Math.trunc(Number(input.minStock) || 0));
    await setDoc(doc(db, 'workspaces', workspaceId, 'products', id), {
      workspaceId,
      ownerId,
      sku: sanitizeSku(input.sku),
      name: input.name.trim().slice(0, LIMITS.productName),
      category: (input.category.trim() || 'Umum').slice(0, LIMITS.category),
      stock,
      minStock,
      costPrice: Math.max(0, Math.round(Number(input.costPrice) || 0)),
      sellPrice: Math.max(0, Math.round(Number(input.sellPrice) || 0)),
      shopeeItemId: (input.shopeeItemId || '').trim().slice(0, LIMITS.marketplaceId),
      tiktokProductId: (input.tiktokProductId || '').trim().slice(0, LIMITS.marketplaceId),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProductDetails(
  workspaceId: string,
  productId: string,
  input: Omit<ProductInput, 'stock'>,
): Promise<void> {
  const path = `workspaces/${workspaceId}/products/${productId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'products', productId), {
      sku: sanitizeSku(input.sku),
      name: input.name.trim().slice(0, LIMITS.productName),
      category: (input.category.trim() || 'Umum').slice(0, LIMITS.category),
      minStock: Math.max(0, Math.trunc(Number(input.minStock) || 0)),
      costPrice: Math.max(0, Math.round(Number(input.costPrice) || 0)),
      sellPrice: Math.max(0, Math.round(Number(input.sellPrice) || 0)),
      shopeeItemId: (input.shopeeItemId || '').trim().slice(0, LIMITS.marketplaceId),
      tiktokProductId: (input.tiktokProductId || '').trim().slice(0, LIMITS.marketplaceId),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProductDoc(workspaceId: string, productId: string): Promise<void> {
  const path = `workspaces/${workspaceId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adjustProductStockAtomic(
  workspaceId: string,
  ownerId: string,
  productId: string,
  mode: 'restock' | 'set_exact',
  quantityOrTarget: number,
  note: string,
): Promise<{before: number; after: number}> {
  const prodRef = doc(db, 'workspaces', workspaceId, 'products', productId);
  const movId = makeSafeId('mov');
  const movRef = doc(db, 'workspaces', workspaceId, 'stockMovements', movId);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(prodRef);
      if (!snap.exists()) {
        throw new Error('Produk tidak ditemukan.');
      }
      const data = snap.data() as Product;
      const before = Math.max(0, Math.trunc(Number(data.stock) || 0));
      const cleanVal = Math.max(0, Math.trunc(Number(quantityOrTarget) || 0));
      const after = mode === 'restock' ? before + cleanVal : cleanVal;
      const delta = after - before;

      if (delta === 0) {
        return {before, after};
      }

      tx.update(prodRef, {
        stock: after,
        updatedAt: serverTimestamp(),
      });

      const movType: MovementType = mode === 'restock' ? 'restock' : 'adjustment';
      tx.set(movRef, {
        workspaceId,
        ownerId,
        productId,
        sku: data.sku,
        productName: data.name,
        type: movType,
        platform: 'warehouse',
        delta,
        stockBefore: before,
        stockAfter: after,
        refOrderSn: '',
        note: (note.trim() || (mode === 'restock' ? 'Penambahan stok gudang' : 'Stock opname manual')).slice(
          0,
          LIMITS.note,
        ),
        createdAt: serverTimestamp(),
      });

      return {before, after};
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'Produk tidak ditemukan.') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}/products/${productId}`);
  }
}

export interface CreateOrderInput {
  orderSn: string;
  platform: Platform;
  customerLabel: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  platformFee: number;
  affiliateFee: number;
  voucherDiscount: number;
  shippingSubsidy: number;
  status: OrderStatus;
  source: OrderSource;
  orderDate?: string;
}

export async function createOrderAtomic(
  workspaceId: string,
  ownerId: string,
  input: CreateOrderInput,
): Promise<{orderId: string; stockBefore: number; stockAfter: number}> {
  const orderId = makeSafeId('ord');
  const movId = makeSafeId('mov');
  const logId = makeSafeId('log');
  const prodRef = doc(db, 'workspaces', workspaceId, 'products', input.productId);
  const orderRef = doc(db, 'workspaces', workspaceId, 'orders', orderId);
  const movRef = doc(db, 'workspaces', workspaceId, 'stockMovements', movId);
  const logRef = doc(db, 'workspaces', workspaceId, 'integrationLogs', logId);

  const qty = Math.max(1, Math.trunc(Number(input.quantity) || 1));
  const shouldDeduct = !['cancelled', 'returned'].includes(input.status);
  const cleanSn = sanitizeOrderSn(input.orderSn);
  const orderDate =
    input.orderDate && /^\d{4}-\d{2}-\d{2}$/.test(input.orderDate) ? input.orderDate : todayISO();

  try {
    return await runTransaction(db, async (tx) => {
      const prodSnap = await tx.get(prodRef);
      if (!prodSnap.exists()) {
        throw new Error('Produk SKU tidak ditemukan di master inventori.');
      }
      const prod = prodSnap.data() as Product;
      const stockBefore = Math.max(0, Math.trunc(Number(prod.stock) || 0));

      if (shouldDeduct && stockBefore < qty) {
        throw new Error(
          `Stok ${prod.sku} tidak mencukupi. Tersedia ${stockBefore} pcs, dibutuhkan ${qty} pcs.`,
        );
      }

      const stockAfter = shouldDeduct ? stockBefore - qty : stockBefore;
      const unitPrice = Math.max(0, Math.round(Number(input.unitPrice) || 0));
      const unitCost = Math.max(0, Math.round(Number(prod.costPrice) || 0));
      const grossAmount = qty * unitPrice;
      const platformFee = Math.max(0, Math.round(Number(input.platformFee) || 0));
      const affiliateFee = Math.max(0, Math.round(Number(input.affiliateFee) || 0));
      const voucherDiscount = Math.max(0, Math.round(Number(input.voucherDiscount) || 0));
      const shippingSubsidy = Math.max(0, Math.round(Number(input.shippingSubsidy) || 0));
      const netRevenue = grossAmount - platformFee - affiliateFee - voucherDiscount - shippingSubsidy;
      const netProfit = netRevenue - qty * unitCost;

      if (shouldDeduct) {
        tx.update(prodRef, {
          stock: stockAfter,
          updatedAt: serverTimestamp(),
        });

        tx.set(movRef, {
          workspaceId,
          ownerId,
          productId: input.productId,
          sku: prod.sku,
          productName: prod.name,
          type: 'order_in',
          platform: input.platform,
          delta: -qty,
          stockBefore,
          stockAfter,
          refOrderSn: cleanSn,
          note:
            input.source === 'webhook_sim'
              ? `Sinkronisasi webhook ${input.platform === 'shopee' ? 'Shopee' : 'TikTok Shop'}`
              : input.source === 'csv_import'
                ? 'Import CSV pesanan'
                : 'Input pesanan manual',
          createdAt: serverTimestamp(),
        });
      }

      tx.set(orderRef, {
        workspaceId,
        ownerId,
        orderSn: cleanSn,
        platform: input.platform,
        customerLabel: (input.customerLabel.trim() || 'Pembeli').slice(0, LIMITS.customerLabel),
        productId: input.productId,
        productName: prod.name.slice(0, LIMITS.productName),
        sku: prod.sku,
        quantity: qty,
        unitPrice,
        unitCost,
        grossAmount,
        platformFee,
        affiliateFee,
        voucherDiscount,
        shippingSubsidy,
        netRevenue,
        netProfit,
        status: input.status,
        stockApplied: shouldDeduct,
        source: input.source,
        orderDate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const eventType: LogEventType =
        input.source === 'webhook_sim'
          ? 'order_webhook'
          : input.source === 'csv_import'
            ? 'csv_import'
            : 'stock_sync';

      tx.set(logRef, {
        workspaceId,
        ownerId,
        platform: input.platform === 'manual' ? 'system' : input.platform,
        eventType,
        status: 'success',
        summary: `Pesanan ${cleanSn} (${prod.sku} x${qty}) masuk. Stok ${stockBefore} -> ${stockAfter}.`.slice(
          0,
          LIMITS.logSummary,
        ),
        createdAt: serverTimestamp(),
      });

      return {orderId, stockBefore, stockAfter};
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Stok ') || error.message.includes('Produk SKU'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}/orders/${orderId}`);
  }
}

export async function updateOrderStatusAtomic(
  workspaceId: string,
  ownerId: string,
  order: Order,
  newStatus: OrderStatus,
): Promise<void> {
  if (order.status === newStatus) return;
  const orderRef = doc(db, 'workspaces', workspaceId, 'orders', order.id);
  const prodRef = doc(db, 'workspaces', workspaceId, 'products', order.productId);
  const movId = makeSafeId('mov');
  const movRef = doc(db, 'workspaces', workspaceId, 'stockMovements', movId);

  const isRestockStatus = newStatus === 'cancelled' || newStatus === 'returned';

  try {
    await runTransaction(db, async (tx) => {
      const ordSnap = await tx.get(orderRef);
      if (!ordSnap.exists()) throw new Error('Pesanan tidak ditemukan.');
      const curOrder = ordSnap.data() as Order;
      if (['cancelled', 'returned'].includes(curOrder.status)) {
        throw new Error('Pesanan yang sudah dibatalkan atau diretur tidak bisa diubah kembali.');
      }

      if (isRestockStatus && curOrder.stockApplied) {
        const prodSnap = await tx.get(prodRef);
        if (prodSnap.exists()) {
          const prod = prodSnap.data() as Product;
          const before = Math.max(0, Math.trunc(Number(prod.stock) || 0));
          const qty = Math.max(1, Math.trunc(Number(curOrder.quantity) || 1));
          const after = before + qty;

          tx.update(prodRef, {
            stock: after,
            updatedAt: serverTimestamp(),
          });

          tx.set(movRef, {
            workspaceId,
            ownerId,
            productId: curOrder.productId,
            sku: curOrder.sku,
            productName: curOrder.productName,
            type: newStatus === 'cancelled' ? 'order_cancelled' : 'order_returned',
            platform: curOrder.platform,
            delta: qty,
            stockBefore: before,
            stockAfter: after,
            refOrderSn: curOrder.orderSn,
            note:
              newStatus === 'cancelled'
                ? 'Pengembalian stok otomatis (pesanan dibatalkan)'
                : 'Pengembalian stok otomatis (retur / gagal COD)',
            createdAt: serverTimestamp(),
          });
        }

        tx.update(orderRef, {
          status: newStatus,
          stockApplied: false,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(orderRef, {
          status: newStatus,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Pesanan')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${workspaceId}/orders/${order.id}`);
  }
}

export async function createExpense(
  workspaceId: string,
  ownerId: string,
  input: {category: ExpenseCategory; title: string; amount: number; expenseDate: string},
): Promise<void> {
  const id = makeSafeId('exp');
  const path = `workspaces/${workspaceId}/expenses/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'expenses', id), {
      workspaceId,
      ownerId,
      category: input.category,
      title: input.title.trim().slice(0, LIMITS.expenseTitle),
      amount: Math.max(0, Math.round(Number(input.amount) || 0)),
      expenseDate: /^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate) ? input.expenseDate : todayISO(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteExpenseDoc(workspaceId: string, expenseId: string): Promise<void> {
  const path = `workspaces/${workspaceId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordIntegrationLog(
  workspaceId: string,
  ownerId: string,
  platform: LogPlatform,
  eventType: LogEventType,
  status: LogStatus,
  summary: string,
): Promise<void> {
  const id = makeSafeId('log');
  const path = `workspaces/${workspaceId}/integrationLogs/${id}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'integrationLogs', id), {
      workspaceId,
      ownerId,
      platform,
      eventType,
      status,
      summary: summary.trim().slice(0, LIMITS.logSummary),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Seeds exactly 10 sample documents (4 products, 4 orders, 2 expenses) on explicit user click
 * so owners can immediately test real-time stock deductions and P&L statements.
 */
export async function seedSampleStoreData(
  workspaceId: string,
  ownerId: string,
  workspace: Workspace,
): Promise<void> {
  const batch = writeBatch(db);
  const today = new Date();
  const dateDaysAgo = (days: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const sampleProducts = [
    {
      id: 'prd_demo_kemeja_linen',
      sku: 'KML-WHT-L',
      name: 'Kemeja Linen Oversize Putih L',
      category: 'Fashion',
      stock: 42,
      minStock: 10,
      costPrice: 78000,
      sellPrice: 159000,
      shopeeItemId: '24881019231',
      tiktokProductId: '1729481029384',
    },
    {
      id: 'prd_demo_tas_kanvas',
      sku: 'TSK-BLK-01',
      name: 'Tas Tote Kanvas Tebal Hitam',
      category: 'Aksesoris',
      stock: 8,
      minStock: 12,
      costPrice: 45000,
      sellPrice: 99000,
      shopeeItemId: '24881019244',
      tiktokProductId: '1729481029412',
    },
    {
      id: 'prd_demo_tumbler_ss',
      sku: 'TMB-SND-600',
      name: 'Tumbler Stainless Vacuum 600ml',
      category: 'Rumah Tangga',
      stock: 65,
      minStock: 15,
      costPrice: 52000,
      sellPrice: 119000,
      shopeeItemId: '24881019301',
      tiktokProductId: '1729481029550',
    },
    {
      id: 'prd_demo_serum_vitc',
      sku: 'SRM-VTC-30',
      name: 'Serum Wajah Brightening 30ml',
      category: 'Skincare',
      stock: 29,
      minStock: 10,
      costPrice: 38000,
      sellPrice: 89000,
      shopeeItemId: '24881019412',
      tiktokProductId: '1729481029601',
    },
  ];

  for (const p of sampleProducts) {
    batch.set(doc(db, 'workspaces', workspaceId, 'products', p.id), {
      workspaceId,
      ownerId,
      sku: p.sku,
      name: p.name,
      category: p.category,
      stock: p.stock,
      minStock: p.minStock,
      costPrice: p.costPrice,
      sellPrice: p.sellPrice,
      shopeeItemId: p.shopeeItemId,
      tiktokProductId: p.tiktokProductId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const sampleOrders = [
    {
      id: 'ord_demo_sp_1',
      orderSn: 'SP270101A82K',
      platform: 'shopee' as Platform,
      customerLabel: 'Rina W.',
      prod: sampleProducts[0],
      qty: 3,
      voucher: 15000,
      shippingSubsidy: 5000,
      status: 'completed' as OrderStatus,
      daysAgo: 2,
    },
    {
      id: 'ord_demo_tt_1',
      orderSn: 'TTS7490192831',
      platform: 'tiktok' as Platform,
      customerLabel: 'dimas.pratama',
      prod: sampleProducts[2],
      qty: 4,
      voucher: 10000,
      shippingSubsidy: 4000,
      status: 'shipped' as OrderStatus,
      daysAgo: 1,
    },
    {
      id: 'ord_demo_tt_2',
      orderSn: 'TTS7490193014',
      platform: 'tiktok' as Platform,
      customerLabel: 'sari_ayu98',
      prod: sampleProducts[3],
      qty: 5,
      voucher: 12000,
      shippingSubsidy: 5000,
      status: 'completed' as OrderStatus,
      daysAgo: 0,
    },
    {
      id: 'ord_demo_sp_2',
      orderSn: 'SP270101B19Q',
      platform: 'shopee' as Platform,
      customerLabel: 'Fajar N.',
      prod: sampleProducts[1],
      qty: 2,
      voucher: 5000,
      shippingSubsidy: 3000,
      status: 'processing' as OrderStatus,
      daysAgo: 0,
    },
  ];

  for (const o of sampleOrders) {
    const gross = o.qty * o.prod.sellPrice;
    const feePct = o.platform === 'shopee' ? workspace.shopeeFeePct : workspace.tiktokFeePct;
    const platformFee = Math.round((gross * feePct) / 100);
    const affiliateFee =
      o.platform === 'tiktok' ? Math.round((gross * workspace.affiliateFeePct) / 100) : 0;
    const netRevenue = gross - platformFee - affiliateFee - o.voucher - o.shippingSubsidy;
    const netProfit = netRevenue - o.qty * o.prod.costPrice;

    batch.set(doc(db, 'workspaces', workspaceId, 'orders', o.id), {
      workspaceId,
      ownerId,
      orderSn: o.orderSn,
      platform: o.platform,
      customerLabel: o.customerLabel,
      productId: o.prod.id,
      productName: o.prod.name,
      sku: o.prod.sku,
      quantity: o.qty,
      unitPrice: o.prod.sellPrice,
      unitCost: o.prod.costPrice,
      grossAmount: gross,
      platformFee,
      affiliateFee,
      voucherDiscount: o.voucher,
      shippingSubsidy: o.shippingSubsidy,
      netRevenue,
      netProfit,
      status: o.status,
      stockApplied: true,
      source: 'manual',
      orderDate: dateDaysAgo(o.daysAgo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'workspaces', workspaceId, 'expenses', 'exp_demo_ads_sp'), {
    workspaceId,
    ownerId,
    category: 'ads_shopee',
    title: 'Saldo Iklan Kata Kunci Shopee',
    amount: 180000,
    expenseDate: dateDaysAgo(1),
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'workspaces', workspaceId, 'expenses', 'exp_demo_ads_tt'), {
    workspaceId,
    ownerId,
    category: 'ads_tiktok',
    title: 'Boost GMV Max TikTok Shop',
    amount: 150000,
    expenseDate: dateDaysAgo(0),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}`);
  }
}
