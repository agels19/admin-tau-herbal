import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import express, {type Request, type Response} from 'express';
import {z} from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type RawBodyRequest = Request & {rawBody?: string};

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  express.json({
    limit: '512kb',
    verify: (req, _res, buf) => {
      (req as RawBodyRequest).rawBody = buf.toString('utf8');
    },
  }),
);

function hasEnv(name: string): boolean {
  const val = process.env[name];
  return typeof val === 'string' && val.trim().length > 0;
}

function timingSafeHexEquals(provided: string, expected: string): boolean {
  try {
    const cleanProvided = provided.trim().toLowerCase();
    const cleanExpected = expected.trim().toLowerCase();
    if (cleanProvided.length !== cleanExpected.length) return false;
    return crypto.timingSafeEqual(
      Buffer.from(cleanProvided, 'utf8'),
      Buffer.from(cleanExpected, 'utf8'),
    );
  } catch {
    return false;
  }
}

function signShopeeV2(
  partnerKey: string,
  partnerId: string,
  apiPath: string,
  timestamp: number,
  accessToken = '',
  shopId = '',
): string {
  const baseString = `${partnerId}${apiPath}${timestamp}${accessToken}${shopId}`;
  return crypto.createHmac('sha256', partnerKey).update(baseString).digest('hex');
}

function signTikTokV202309(
  appSecret: string,
  apiPath: string,
  params: Record<string, string>,
  rawBody: string,
): string {
  const sortedKeys = Object.keys(params)
    .filter((k) => k !== 'sign' && k !== 'access_token')
    .sort();
  const paramStr = sortedKeys.map((k) => `${k}${params[k]}`).join('');
  const wrapped = `${appSecret}${apiPath}${paramStr}${rawBody}${appSecret}`;
  return crypto.createHmac('sha256', appSecret).update(wrapped).digest('hex');
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({status: 'ok'});
});

// Integration readiness check (returns booleans only, never secret values)
app.get('/api/integrations/status', (_req: Request, res: Response) => {
  const shopeePartnerId = hasEnv('SHOPEE_PARTNER_ID');
  const shopeePartnerKey = hasEnv('SHOPEE_PARTNER_KEY');
  const tiktokAppKey = hasEnv('TIKTOK_APP_KEY');
  const tiktokAppSecret = hasEnv('TIKTOK_APP_SECRET');

  const shopeeMissing: string[] = [];
  if (!shopeePartnerId) shopeeMissing.push('SHOPEE_PARTNER_ID');
  if (!shopeePartnerKey) shopeeMissing.push('SHOPEE_PARTNER_KEY');

  const tiktokMissing: string[] = [];
  if (!tiktokAppKey) tiktokMissing.push('TIKTOK_APP_KEY');
  if (!tiktokAppSecret) tiktokMissing.push('TIKTOK_APP_SECRET');

  res.json({
    shopee: {
      configured: shopeeMissing.length === 0,
      missing: shopeeMissing,
      hasRedirectUrl: hasEnv('SHOPEE_REDIRECT_URL'),
      webhookPath: '/api/webhooks/shopee',
      apiVersion: 'Shopee Open Platform v2',
    },
    tiktok: {
      configured: tiktokMissing.length === 0,
      missing: tiktokMissing,
      hasRedirectUrl: hasEnv('TIKTOK_REDIRECT_URL'),
      webhookPath: '/api/webhooks/tiktok',
      apiVersion: 'TikTok Shop Open API v202309',
    },
  });
});

// Signature preview endpoints for API architecture testing
const shopeeSignSchema = z.object({
  apiPath: z.string().min(1).max(160).regex(/^\/api\/v2\/[a-zA-Z0-9_/\-]+$/),
  shopId: z.string().max(40).regex(/^[0-9]*$/).optional().default('123456789'),
  timestamp: z.number().int().positive().optional(),
});

app.post('/api/integrations/shopee/preview-sign', (req: Request, res: Response) => {
  const parsed = shopeeSignSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Parameter Shopee tidak valid.', details: parsed.error.flatten()});
    return;
  }

  const ts = parsed.data.timestamp ?? Math.floor(Date.now() / 1000);
  const liveMode = hasEnv('SHOPEE_PARTNER_ID') && hasEnv('SHOPEE_PARTNER_KEY');
  const partnerId = liveMode ? String(process.env.SHOPEE_PARTNER_ID).trim() : '2000000';
  const partnerKey = liveMode
    ? String(process.env.SHOPEE_PARTNER_KEY).trim()
    : 'SANDBOX_SAMPLE_KEY_NOT_FOR_PROD';

  const signature = signShopeeV2(
    partnerKey,
    partnerId,
    parsed.data.apiPath,
    ts,
    '<access_token>',
    parsed.data.shopId,
  );

  res.json({
    platform: 'shopee',
    mode: liveMode ? 'live_env' : 'preview_sample',
    timestamp: ts,
    baseStringPattern: `${liveMode ? 'PARTNER_ID' : partnerId}${parsed.data.apiPath}${ts}<access_token>${parsed.data.shopId}`,
    signaturePreview: signature.slice(0, 24) + '...' + signature.slice(-8),
    algorithm: 'HMAC-SHA256',
  });
});

const tiktokSignSchema = z.object({
  apiPath: z.string().min(1).max(160).regex(/^\/order\/[a-zA-Z0-9_/\-]+$/),
  shopCipher: z.string().max(80).regex(/^[a-zA-Z0-9_\-]*$/).optional().default('TTP_DEMO_CIPHER'),
  timestamp: z.number().int().positive().optional(),
});

app.post('/api/integrations/tiktok/preview-sign', (req: Request, res: Response) => {
  const parsed = tiktokSignSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Parameter TikTok tidak valid.', details: parsed.error.flatten()});
    return;
  }

  const ts = parsed.data.timestamp ?? Math.floor(Date.now() / 1000);
  const liveMode = hasEnv('TIKTOK_APP_KEY') && hasEnv('TIKTOK_APP_SECRET');
  const appKey = liveMode ? String(process.env.TIKTOK_APP_KEY).trim() : '6demoappkey';
  const appSecret = liveMode
    ? String(process.env.TIKTOK_APP_SECRET).trim()
    : 'SANDBOX_SAMPLE_SECRET_NOT_FOR_PROD';

  const params: Record<string, string> = {
    app_key: appKey,
    shop_cipher: parsed.data.shopCipher,
    timestamp: String(ts),
  };

  const sampleBody = JSON.stringify({page_size: 20, order_status: 'AWAITING_SHIPMENT'});
  const signature = signTikTokV202309(appSecret, parsed.data.apiPath, params, sampleBody);

  res.json({
    platform: 'tiktok',
    mode: liveMode ? 'live_env' : 'preview_sample',
    timestamp: ts,
    canonicalPattern: `<APP_SECRET>${parsed.data.apiPath}app_key...shop_cipher${parsed.data.shopCipher}timestamp${ts}<BODY><APP_SECRET>`,
    signaturePreview: signature.slice(0, 24) + '...' + signature.slice(-8),
    algorithm: 'HMAC-SHA256',
  });
});

// Unified webhook normalization schemas
const shopeeWebhookSchema = z.object({
  simulation: z.boolean().optional().default(false),
  code: z.number().int().optional().default(3),
  shop_id: z.number().int().positive().optional().default(123456789),
  timestamp: z.number().int().positive().optional(),
  data: z.object({
    ordersn: z.string().min(3).max(64).regex(/^[a-zA-Z0-9_\-]+$/),
    status: z.enum(['UNPAID', 'READY_TO_SHIP', 'PROCESSED', 'SHIPPED', 'COMPLETED', 'CANCELLED', 'IN_CANCEL', 'TO_RETURN']),
    buyer_username: z.string().min(1).max(60),
    sku: z.string().min(2).max(40),
    quantity: z.number().int().min(1).max(10000),
    unit_price: z.number().min(0).max(1000000000),
    commission_fee: z.number().min(0).max(100000000).optional().default(0),
    service_fee: z.number().min(0).max(100000000).optional().default(0),
    voucher_from_seller: z.number().min(0).max(100000000).optional().default(0),
    shipping_subsidy: z.number().min(0).max(100000000).optional().default(0),
  }),
});

function mapShopeeStatus(raw: z.infer<typeof shopeeWebhookSchema>['data']['status']) {
  switch (raw) {
    case 'UNPAID':
      return 'pending';
    case 'READY_TO_SHIP':
    case 'PROCESSED':
      return 'processing';
    case 'SHIPPED':
      return 'shipped';
    case 'COMPLETED':
      return 'completed';
    case 'CANCELLED':
    case 'IN_CANCEL':
      return 'cancelled';
    case 'TO_RETURN':
      return 'returned';
  }
}

app.post('/api/webhooks/shopee', (req: RawBodyRequest, res: Response) => {
  const parsed = shopeeWebhookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Payload webhook Shopee tidak valid.', details: parsed.error.flatten()});
    return;
  }

  const secretConfigured = hasEnv('SHOPEE_PARTNER_KEY');
  const rawBody = req.rawBody ?? '';

  if (secretConfigured && !parsed.data.simulation) {
    const providedSig = String(req.headers.authorization || req.headers['x-shopee-hmac'] || '');
    const callbackUrl = `${process.env.APP_URL || ''}/api/webhooks/shopee`;
    const baseStr = `${callbackUrl}|${rawBody}`;
    const expectedSig = crypto
      .createHmac('sha256', String(process.env.SHOPEE_PARTNER_KEY).trim())
      .update(baseStr)
      .digest('hex');

    if (!providedSig || !timingSafeHexEquals(providedSig, expectedSig)) {
      res.status(401).json({error: 'Signature HMAC-SHA256 Shopee tidak valid.'});
      return;
    }
  } else if (!parsed.data.simulation) {
    res.status(503).json({
      error: 'SHOPEE_PARTNER_KEY belum dikonfigurasi pada server.',
    });
    return;
  }

  const d = parsed.data.data;
  const grossAmount = d.quantity * d.unit_price;
  const platformFee = d.commission_fee + d.service_fee;
  const normalized = {
    orderSn: d.ordersn,
    platform: 'shopee' as const,
    customerLabel: d.buyer_username.slice(0, 60),
    sku: d.sku.toUpperCase(),
    quantity: d.quantity,
    unitPrice: d.unit_price,
    grossAmount,
    platformFee,
    affiliateFee: 0,
    voucherDiscount: d.voucher_from_seller,
    shippingSubsidy: d.shipping_subsidy,
    status: mapShopeeStatus(d.status),
    verified: secretConfigured && !parsed.data.simulation,
    idempotencyKey: `shopee:${d.ordersn}`,
    receivedAt: new Date().toISOString(),
  };

  res.json({
    ok: true,
    mode: parsed.data.simulation ? 'simulation_normalized' : 'verified_live',
    normalizedOrder: normalized,
  });
});

const tiktokWebhookSchema = z.object({
  simulation: z.boolean().optional().default(false),
  type: z.number().int().optional().default(1),
  shop_id: z.string().min(1).max(64).optional().default('749000111222'),
  timestamp: z.number().int().positive().optional(),
  data: z.object({
    order_id: z.string().min(3).max(64).regex(/^[a-zA-Z0-9_\-]+$/),
    order_status: z.enum([
      'UNPAID',
      'AWAITING_SHIPMENT',
      'AWAITING_COLLECTION',
      'IN_TRANSIT',
      'DELIVERED',
      'COMPLETED',
      'CANCELLED',
      'RETURN_REQUESTED',
    ]),
    buyer_handle: z.string().min(1).max(60),
    seller_sku: z.string().min(2).max(40),
    quantity: z.number().int().min(1).max(10000),
    sale_price: z.number().min(0).max(1000000000),
    platform_commission: z.number().min(0).max(100000000).optional().default(0),
    affiliate_commission: z.number().min(0).max(100000000).optional().default(0),
    seller_discount: z.number().min(0).max(100000000).optional().default(0),
    shipping_fee_seller_discount: z.number().min(0).max(100000000).optional().default(0),
  }),
});

function mapTikTokStatus(raw: z.infer<typeof tiktokWebhookSchema>['data']['order_status']) {
  switch (raw) {
    case 'UNPAID':
      return 'pending';
    case 'AWAITING_SHIPMENT':
    case 'AWAITING_COLLECTION':
      return 'processing';
    case 'IN_TRANSIT':
      return 'shipped';
    case 'DELIVERED':
    case 'COMPLETED':
      return 'completed';
    case 'CANCELLED':
      return 'cancelled';
    case 'RETURN_REQUESTED':
      return 'returned';
  }
}

app.post('/api/webhooks/tiktok', (req: RawBodyRequest, res: Response) => {
  const parsed = tiktokWebhookSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({error: 'Payload webhook TikTok Shop tidak valid.', details: parsed.error.flatten()});
    return;
  }

  const secretConfigured = hasEnv('TIKTOK_APP_SECRET');
  const rawBody = req.rawBody ?? '';

  if (secretConfigured && !parsed.data.simulation) {
    const providedSig = String(req.headers['x-tts-signature'] || req.headers.authorization || '');
    const appKey = String(process.env.TIKTOK_APP_KEY || '').trim();
    const expectedSig = crypto
      .createHmac('sha256', String(process.env.TIKTOK_APP_SECRET).trim())
      .update(`${appKey}${rawBody}`)
      .digest('hex');

    if (!providedSig || !timingSafeHexEquals(providedSig, expectedSig)) {
      res.status(401).json({error: 'Signature HMAC-SHA256 TikTok Shop tidak valid.'});
      return;
    }
  } else if (!parsed.data.simulation) {
    res.status(503).json({
      error: 'TIKTOK_APP_SECRET belum dikonfigurasi pada server.',
    });
    return;
  }

  const d = parsed.data.data;
  const grossAmount = d.quantity * d.sale_price;
  const normalized = {
    orderSn: d.order_id,
    platform: 'tiktok' as const,
    customerLabel: d.buyer_handle.slice(0, 60),
    sku: d.seller_sku.toUpperCase(),
    quantity: d.quantity,
    unitPrice: d.sale_price,
    grossAmount,
    platformFee: d.platform_commission,
    affiliateFee: d.affiliate_commission,
    voucherDiscount: d.seller_discount,
    shippingSubsidy: d.shipping_fee_seller_discount,
    status: mapTikTokStatus(d.order_status),
    verified: secretConfigured && !parsed.data.simulation,
    idempotencyKey: `tiktok:${d.order_id}`,
    receivedAt: new Date().toISOString(),
  };

  res.json({
    ok: true,
    mode: parsed.data.simulation ? 'simulation_normalized' : 'verified_live',
    normalizedOrder: normalized,
  });
});

// Mount Vite in dev or serve built assets in production
async function start() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const publicDir = fs.existsSync(path.join(distDir, 'index.html'))
      ? distDir
      : path.resolve(__dirname, 'dist');
    app.use(express.static(publicDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(publicDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`NiagaSync server running on http://0.0.0.0:${port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
