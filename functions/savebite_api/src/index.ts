import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import catalyst from 'zcatalyst-sdk-node';
import { z, ZodError } from 'zod';
import { linearPrice, matchDeals, type DealCandidate } from './domain';
import { buildSeedDeal, seedDeals, seedMerchants } from './seed';

type DataRow = Record<string, unknown> & { ROWID: string };
type CatalystApp = ReturnType<typeof catalyst.initialize>;

class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const dealQuerySchema = z.object({
  zone: z.string().trim().min(1).max(80).optional(),
  cuisine: z.string().trim().min(1).max(80).optional(),
  maxPrice: z.coerce.number().finite().positive().optional(),
});

const conciergeSchema = z.object({
  prompt: z.string().trim().min(1).max(500),
});

const lockCartSchema = z.object({
  cartId: z.string().uuid(),
  items: z.array(z.object({
    dealId: z.string().trim().min(1).max(30),
    quantity: z.number().int().min(1).max(10),
  })).min(1).max(20),
});

const cartQuerySchema = z.object({
  cartId: z.string().uuid(),
});

const checkoutSchema = z.object({
  cartId: z.string().uuid(),
  fulfillment: z.enum(['pickup', 'delivery']),
  customerRef: z.string().trim().max(80).optional(),
});

const merchantDealSchema = z.object({
  merchantId: z.string().trim().min(1).max(30),
  title: z.string().trim().min(4).max(120),
  cuisine: z.string().trim().min(2).max(80),
  tags: z.array(z.string().trim().min(1).max(30)).max(12),
  originalPrice: z.number().finite().positive().max(100000),
  startPrice: z.number().finite().positive().max(100000),
  floorPrice: z.number().finite().positive().max(100000),
  dynamicPricing: z.boolean().default(true),
  quantity: z.number().int().min(1).max(500),
  expiresAt: z.string().datetime(),
  co2Kg: z.number().finite().min(0).max(1000),
}).refine(
  (value) => value.floorPrice <= value.startPrice && value.startPrice < value.originalPrice,
  { message: 'Prices must satisfy floorPrice <= startPrice < originalPrice.' },
);

const merchantOrdersQuerySchema = z.object({
  merchantId: z.string().trim().min(1).max(30),
});

const merchantAccessRequestSchema = z.object({
  merchantId: z.string().trim().min(1).max(30),
});

const orderStatusSchema = z.object({
  merchantId: z.string().trim().min(1).max(30),
  status: z.enum(['CONFIRMED', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED']),
});

const emptyBodySchema = z.object({}).strict();

let stockQueue: Promise<void> = Promise.resolve();

async function withStockLock<T>(work: () => Promise<T>): Promise<T> {
  const previous = stockQueue;
  let release = (): void => {};
  stockQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toDataRow(value: unknown, tableName: string): DataRow {
  if (!isRecord(value) || (typeof value.ROWID !== 'string' && typeof value.ROWID !== 'number')) {
    throw new Error(`Data Store returned an invalid row for ${tableName}.`);
  }
  return { ...value, ROWID: String(value.ROWID) };
}

async function getRows(app: CatalystApp, tableName: string): Promise<DataRow[]> {
  const table = app.datastore().table(tableName);
  const rows: DataRow[] = [];
  let nextToken: string | undefined;

  do {
    const page = await table.getPagedRows({ maxRows: 200, nextToken });
    rows.push(...page.data.map((row: unknown) => toDataRow(row, tableName)));
    nextToken = page.more_records ? page.next_token : undefined;
  } while (nextToken);

  return rows;
}

function text(row: DataRow, column: string): string {
  const value = row[column];
  if (typeof value !== 'string') {
    throw new Error(`Data Store column ${column} must contain text.`);
  }
  return value;
}

function numberValue(row: DataRow, column: string): number {
  const value = Number(row[column]);
  if (!Number.isFinite(value)) {
    throw new Error(`Data Store column ${column} must contain a finite number.`);
  }
  return value;
}

function parseTags(value: string): string[] {
  const parsed: unknown = JSON.parse(value);
  return z.array(z.string()).parse(parsed);
}

function activeDeal(row: DataRow, now: number): boolean {
  const startsAt = Date.parse(text(row, 'StartsAt'));
  const expiresAt = Date.parse(text(row, 'ExpiresAt'));
  return text(row, 'Status') === 'ACTIVE'
    && Number.isFinite(startsAt)
    && Number.isFinite(expiresAt)
    && startsAt <= now
    && now < expiresAt
    && numberValue(row, 'AvailableStock') > 0;
}

function mapDeal(row: DataRow, now: number) {
  const startsAt = text(row, 'StartsAt');
  const expiresAt = text(row, 'ExpiresAt');
  return {
    id: row.ROWID,
    merchantId: text(row, 'MerchantId'),
    merchant: text(row, 'MerchantName'),
    title: text(row, 'Title'),
    zone: text(row, 'Zone'),
    cuisine: text(row, 'Cuisine'),
    tags: parseTags(text(row, 'Tags')),
    originalPrice: numberValue(row, 'OriginalPrice'),
    startPrice: numberValue(row, 'StartPrice'),
    price: linearPrice(
      numberValue(row, 'StartPrice'),
      numberValue(row, 'FloorPrice'),
      startsAt,
      expiresAt,
      now,
    ),
    floorPrice: numberValue(row, 'FloorPrice'),
    stock: numberValue(row, 'AvailableStock'),
    startsAt,
    expiresAt,
    co2Kg: numberValue(row, 'CO2Kg'),
    hygieneScore: numberValue(row, 'HygieneScore'),
  };
}

function mapMerchant(row: DataRow) {
  return {
    id: row.ROWID,
    name: text(row, 'Name'),
    zone: text(row, 'Zone'),
    cuisine: text(row, 'Cuisine'),
    address: text(row, 'Address'),
    hygieneScore: numberValue(row, 'HygieneScore'),
    closingAt: text(row, 'ClosingAt'),
    description: text(row, 'Description'),
  };
}

function optionalText(row: DataRow, column: string): string {
  const value = row[column];
  return typeof value === 'string' ? value : '';
}

async function authenticatedUser(req: IncomingMessage): Promise<{ id: string; email: string }> {
  const userApp = catalyst.initialize({ headers: req.headers });
  try {
    const user = await userApp.userManagement().getCurrentUser();
    if (!user || typeof user.user_id !== 'string' || !user.user_id) {
      throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Sign in with a Simmer account to continue.');
    }
    return { id: user.user_id, email: user.email_id };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (typeof error === 'string' && /\bstatus (401|403)\b/i.test(error)) {
      throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'Sign in with a Simmer account to continue.');
    }
    throw error;
  }
}

async function requireMerchantOwner(
  app: CatalystApp,
  req: IncomingMessage,
  merchantId: string,
): Promise<DataRow> {
  const user = await authenticatedUser(req);
  const merchants = await getRows(app, 'Merchants');
  const merchant = merchants.find((row) => row.ROWID === merchantId);
  if (!merchant || text(merchant, 'Status') !== 'ACTIVE') {
    throw new HttpError(404, 'MERCHANT_NOT_FOUND', 'Active kitchen was not found.');
  }
  if (optionalText(merchant, 'OwnerUserId') !== user.id) {
    throw new HttpError(403, 'MERCHANT_ACCESS_DENIED', 'This account is not approved to manage this kitchen.');
  }
  return merchant;
}

async function getActiveDeals(app: CatalystApp, now = Date.now()) {
  const rows = await getRows(app, 'SurplusDeals');
  return rows.filter((row) => activeDeal(row, now)).map((row) => mapDeal(row, now));
}

async function parseBody(req: IncomingMessage): Promise<unknown> {
  const request = req as IncomingMessage & { body?: unknown };
  if (request.body !== undefined) {
    if (typeof request.body === 'string') {
      try {
        return JSON.parse(request.body) as unknown;
      } catch {
        throw new HttpError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
      }
    }
    return request.body;
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > 1_000_000) {
      throw new HttpError(413, 'BODY_TOO_LARGE', 'Request body exceeds the 1 MB limit.');
    }
    chunks.push(buffer);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  return schema.parse(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

function rowStatus(row: DataRow): string {
  return text(row, 'Status');
}

function parseOrderItems(row: DataRow): Array<{
  dealId: string;
  merchantId: string;
  title: string;
  quantity: number;
  unitPrice: number;
}> {
  const parsed: unknown = JSON.parse(text(row, 'Items'));
  return z.array(z.object({
    dealId: z.string(),
    merchantId: z.string(),
    title: z.string(),
    quantity: z.number(),
    unitPrice: z.number(),
  })).parse(parsed);
}

async function releaseExpiredLocks(app: CatalystApp, now = Date.now()): Promise<void> {
  const cartRows = await getRows(app, 'CartItems');
  const expired = cartRows.filter((row) =>
    rowStatus(row) === 'LOCKED' && Date.parse(text(row, 'LockExpiresAt')) <= now,
  );
  const cartTable = app.datastore().table('CartItems');
  const dealsTable = app.datastore().table('SurplusDeals');

  for (const cartItem of expired) {
    const quantity = numberValue(cartItem, 'Quantity');
    const dealId = text(cartItem, 'DealId');
    const dealRow = toDataRow(await dealsTable.getRow(dealId), 'SurplusDeals');
    await cartTable.updateRow({ ROWID: cartItem.ROWID, Status: 'EXPIRED' });
    await dealsTable.updateRow({
      ROWID: dealId,
      AvailableStock: numberValue(dealRow, 'AvailableStock') + quantity,
    });
  }
}

async function getCart(app: CatalystApp, cartId: string) {
  const cartRows = await getRows(app, 'CartItems');
  const locked = cartRows.filter((row) =>
    text(row, 'CartId') === cartId
      && rowStatus(row) === 'LOCKED'
      && Date.parse(text(row, 'LockExpiresAt')) > Date.now(),
  );
  const dealRows = await getRows(app, 'SurplusDeals');
  const dealsById = new Map(dealRows.map((row) => [row.ROWID, row]));

  return locked.map((row) => {
    const deal = dealsById.get(text(row, 'DealId'));
    if (!deal) throw new Error(`Locked deal ${text(row, 'DealId')} no longer exists.`);
    return {
      id: row.ROWID,
      dealId: text(row, 'DealId'),
      merchantId: text(row, 'MerchantId'),
      title: text(deal, 'Title'),
      merchant: text(deal, 'MerchantName'),
      quantity: numberValue(row, 'Quantity'),
      unitPrice: numberValue(row, 'UnitPrice'),
      lockExpiresAt: text(row, 'LockExpiresAt'),
      originalPrice: numberValue(deal, 'OriginalPrice'),
      co2Kg: numberValue(deal, 'CO2Kg'),
    };
  });
}

async function lockCart(
  app: CatalystApp,
  input: z.infer<typeof lockCartSchema>,
) {
  await releaseExpiredLocks(app);
  const rows = await getRows(app, 'SurplusDeals');
  const dealsById = new Map(rows.map((row) => [row.ROWID, row]));
  const requested = new Map<string, number>();
  for (const item of input.items) {
    requested.set(item.dealId, (requested.get(item.dealId) ?? 0) + item.quantity);
  }

  const now = Date.now();
  const allocations = Array.from(requested, ([dealId, quantity]) => {
    const deal = dealsById.get(dealId);
    if (!deal || !activeDeal(deal, now)) {
      throw new HttpError(409, 'DEAL_UNAVAILABLE', 'A selected deal is no longer active.');
    }
    const available = numberValue(deal, 'AvailableStock');
    if (quantity > available) {
      throw new HttpError(409, 'INSUFFICIENT_STOCK', `${text(deal, 'Title')} has only ${available} remaining.`);
    }
    return { deal, dealId, quantity, available };
  });

  const dealsTable = app.datastore().table('SurplusDeals');
  const cartTable = app.datastore().table('CartItems');
  const inserted: DataRow[] = [];
  const changed: Array<{ dealId: string; available: number }> = [];
  const lockExpiresAt = new Date(now + 5 * 60_000).toISOString();

  try {
    for (const allocation of allocations) {
      await dealsTable.updateRow({
        ROWID: allocation.dealId,
        AvailableStock: allocation.available - allocation.quantity,
      });
      changed.push({ dealId: allocation.dealId, available: allocation.available });
    }

    for (const allocation of allocations) {
      const row = await cartTable.insertRow({
        CartId: input.cartId,
        DealId: allocation.dealId,
        MerchantId: text(allocation.deal, 'MerchantId'),
        Quantity: allocation.quantity,
        UnitPrice: linearPrice(
          numberValue(allocation.deal, 'StartPrice'),
          numberValue(allocation.deal, 'FloorPrice'),
          text(allocation.deal, 'StartsAt'),
          text(allocation.deal, 'ExpiresAt'),
          now,
        ),
        LockExpiresAt: lockExpiresAt,
        Status: 'LOCKED',
      });
      inserted.push(toDataRow(row, 'CartItems'));
    }
  } catch (error) {
    for (const row of inserted) {
      await cartTable.deleteRow(row.ROWID);
    }
    for (const allocation of changed.reverse()) {
      await dealsTable.updateRow({
        ROWID: allocation.dealId,
        AvailableStock: allocation.available,
      });
    }
    throw error;
  }

  return {
    cartId: input.cartId,
    lockExpiresAt,
    items: await getCart(app, input.cartId),
  };
}

async function checkout(
  app: CatalystApp,
  input: z.infer<typeof checkoutSchema>,
) {
  await releaseExpiredLocks(app);
  const orderRows = await getRows(app, 'Orders');
  const existing = orderRows.find((row) =>
    text(row, 'CartId') === input.cartId && rowStatus(row) !== 'CANCELLED',
  );
  const cartRows = await getRows(app, 'CartItems');
  const items = cartRows.filter((row) =>
    text(row, 'CartId') === input.cartId
      && rowStatus(row) === 'LOCKED'
      && Date.parse(text(row, 'LockExpiresAt')) > Date.now(),
  );

  if (!existing && items.length === 0) {
    throw new HttpError(409, 'CART_EXPIRED', 'No active stock locks remain for this cart.');
  }

  let order = existing;
  if (!order) {
    const dealRows = await getRows(app, 'SurplusDeals');
    const dealsById = new Map(dealRows.map((row) => [row.ROWID, row]));
    const orderItems = items.map((item) => {
      const deal = dealsById.get(text(item, 'DealId'));
      if (!deal) throw new Error(`Locked deal ${text(item, 'DealId')} no longer exists.`);
      return {
        dealId: text(item, 'DealId'),
        merchantId: text(item, 'MerchantId'),
        title: text(deal, 'Title'),
        quantity: numberValue(item, 'Quantity'),
        unitPrice: numberValue(item, 'UnitPrice'),
      };
    });
    const total = orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const savings = orderItems.reduce((sum, item) => {
      const deal = dealsById.get(item.dealId);
      if (!deal) throw new Error(`Deal ${item.dealId} is missing while calculating savings.`);
      const savedPerItem = numberValue(deal, 'OriginalPrice') - item.unitPrice;
      return sum + savedPerItem * item.quantity;
    }, 0);
    const inserted = await app.datastore().table('Orders').insertRow({
      OrderCode: `SB-${randomBytes(3).toString('hex').toUpperCase()}`,
      CartId: input.cartId,
      CustomerRef: input.customerRef ?? '',
      Items: JSON.stringify(orderItems),
      Total: Math.round(total),
      Savings: Math.round(savings),
      Fulfillment: input.fulfillment.toUpperCase(),
      Status: 'CONFIRMED',
    });
    order = toDataRow(inserted, 'Orders');
  }

  const cartTable = app.datastore().table('CartItems');
  for (const item of items) {
    await cartTable.updateRow({ ROWID: item.ROWID, Status: 'CHECKED_OUT' });
  }

  return {
    orderId: order.ROWID,
    orderCode: text(order, 'OrderCode'),
    status: text(order, 'Status'),
    total: numberValue(order, 'Total'),
    savings: numberValue(order, 'Savings'),
    fulfillment: text(order, 'Fulfillment'),
  };
}

async function listMerchants(app: CatalystApp) {
  const rows = await getRows(app, 'Merchants');
  return rows.filter((row) => text(row, 'Status') === 'ACTIVE').map(mapMerchant);
}

async function getMerchantAccess(app: CatalystApp, req: IncomingMessage) {
  const user = await authenticatedUser(req);
  const merchants = await getRows(app, 'Merchants');
  const owned = merchants.filter((row) =>
    text(row, 'Status') === 'ACTIVE' && optionalText(row, 'OwnerUserId') === user.id,
  );
  const merchantById = new Map(merchants.map((row) => [row.ROWID, row]));
  const requests = await getRows(app, 'MerchantAccessRequests');
  const userRequests = requests
    .filter((row) => text(row, 'UserId') === user.id)
    .map((row) => {
      const merchant = merchantById.get(text(row, 'MerchantId'));
      return {
        id: row.ROWID,
        merchantId: text(row, 'MerchantId'),
        merchantName: merchant ? text(merchant, 'Name') : 'Kitchen no longer available',
        status: text(row, 'Status'),
        requestedAt: text(row, 'RequestedAt'),
      };
    });
  const pending = userRequests.some((request) => request.status === 'PENDING');
  return {
    userId: user.id,
    email: user.email,
    status: owned.length ? 'approved' : pending ? 'pending' : 'none',
    merchants: owned.map(mapMerchant),
    requests: userRequests,
  };
}

async function requestMerchantAccess(
  app: CatalystApp,
  req: IncomingMessage,
  input: z.infer<typeof merchantAccessRequestSchema>,
) {
  const user = await authenticatedUser(req);
  const merchants = await getRows(app, 'Merchants');
  const merchant = merchants.find((row) =>
    row.ROWID === input.merchantId && text(row, 'Status') === 'ACTIVE',
  );
  if (!merchant) throw new HttpError(404, 'MERCHANT_NOT_FOUND', 'Active kitchen was not found.');

  const ownerUserId = optionalText(merchant, 'OwnerUserId');
  if (ownerUserId === user.id) {
    return { status: 200, body: { status: 'approved', merchant: mapMerchant(merchant) } };
  }
  if (ownerUserId) {
    throw new HttpError(409, 'KITCHEN_ALREADY_CLAIMED', 'This kitchen already has an approved owner.');
  }

  const requests = await getRows(app, 'MerchantAccessRequests');
  const existing = requests.find((row) =>
    text(row, 'UserId') === user.id
      && text(row, 'MerchantId') === input.merchantId
      && text(row, 'Status') === 'PENDING',
  );
  if (existing) {
    return { status: 200, body: { status: 'pending', requestId: existing.ROWID } };
  }

  const inserted = await app.datastore().table('MerchantAccessRequests').insertRow({
    UserId: user.id,
    MerchantId: merchant.ROWID,
    Status: 'PENDING',
    RequestedAt: new Date().toISOString(),
  });
  const request = toDataRow(inserted, 'MerchantAccessRequests');
  return { status: 201, body: { status: 'pending', requestId: request.ROWID } };
}

async function seedDatabase(app: CatalystApp) {
  const merchantTable = app.datastore().table('Merchants');
  const existingMerchants = await getRows(app, 'Merchants');
  const merchantIds = new Map(existingMerchants.map((row) => [text(row, 'Name'), row.ROWID]));
  let merchantsAdded = 0;

  for (const merchant of seedMerchants) {
    if (merchantIds.has(merchant.Name)) continue;
    const row = toDataRow(await merchantTable.insertRow(merchant), 'Merchants');
    merchantIds.set(merchant.Name, row.ROWID);
    merchantsAdded += 1;
  }

  const dealTable = app.datastore().table('SurplusDeals');
  const existingDeals = await getRows(app, 'SurplusDeals');
  const existingKeys = new Set(existingDeals.map((row) => `${text(row, 'MerchantId')}:${text(row, 'Title')}`));
  let dealsAdded = 0;
  const now = Date.now();

  for (const deal of seedDeals) {
    const merchantId = merchantIds.get(deal.MerchantName);
    if (!merchantId) throw new Error(`Seed merchant "${deal.MerchantName}" could not be resolved.`);
    if (existingKeys.has(`${merchantId}:${deal.Title}`)) continue;
    await dealTable.insertRow(buildSeedDeal(deal, merchantId, now));
    dealsAdded += 1;
  }

  return { merchantsAdded, dealsAdded, merchantTotal: merchantIds.size };
}

async function route(
  app: CatalystApp,
  req: IncomingMessage,
  url: URL,
  pathname: string,
): Promise<{ status: number; body: unknown }> {
  if (req.method === 'GET' && pathname === '/api/deals') {
    const query = parse(dealQuerySchema, Object.fromEntries(url.searchParams));
    let deals = await getActiveDeals(app);
    if (query.zone) deals = deals.filter((deal) => deal.zone === query.zone);
    if (query.cuisine) deals = deals.filter((deal) => deal.cuisine === query.cuisine);
    if (query.maxPrice) deals = deals.filter((deal) => deal.price <= query.maxPrice!);
    return { status: 200, body: { deals } };
  }

  if (req.method === 'GET' && pathname === '/api/merchants') {
    return { status: 200, body: { merchants: await listMerchants(app) } };
  }

  if (req.method === 'GET' && pathname === '/api/merchant/access') {
    return { status: 200, body: await getMerchantAccess(app, req) };
  }

  if (req.method === 'POST' && pathname === '/api/merchant/access-request') {
    const input = parse(merchantAccessRequestSchema, await parseBody(req));
    return requestMerchantAccess(app, req, input);
  }

  if (req.method === 'POST' && pathname === '/api/ai-concierge') {
    const { prompt } = parse(conciergeSchema, await parseBody(req));
    const activeDeals = await getActiveDeals(app);
    const candidates: DealCandidate[] = activeDeals.map((deal) => ({
      id: deal.id,
      title: deal.title,
      merchant: deal.merchant,
      zone: deal.zone,
      cuisine: deal.cuisine,
      tags: deal.tags,
      price: deal.price,
      expiresAt: deal.expiresAt,
    }));
    const matches = matchDeals(prompt, candidates);
    const answer = matches.length
      ? `I found ${matches.length} active deal${matches.length === 1 ? '' : 's'} in the live rescue network.`
      : 'I could not find an active database deal matching that request. Try a different cuisine, diet, zone, or budget.';
    return { status: 200, body: { answer, matches } };
  }

  if (req.method === 'GET' && pathname === '/api/cart') {
    const query = parse(cartQuerySchema, Object.fromEntries(url.searchParams));
    const items = await withStockLock(async () => {
      await releaseExpiredLocks(app);
      return getCart(app, query.cartId);
    });
    return { status: 200, body: { cartId: query.cartId, items } };
  }

  if (req.method === 'POST' && pathname === '/api/cart/lock') {
    const input = parse(lockCartSchema, await parseBody(req));
    const result = await withStockLock(() => lockCart(app, input));
    return { status: 201, body: result };
  }

  if (req.method === 'POST' && pathname === '/api/orders/checkout') {
    const input = parse(checkoutSchema, await parseBody(req));
    const result = await withStockLock(() => checkout(app, input));
    return { status: 201, body: result };
  }

  if (req.method === 'GET' && pathname === '/api/merchant/deals') {
    const query = parse(merchantOrdersQuerySchema, Object.fromEntries(url.searchParams));
    await requireMerchantOwner(app, req, query.merchantId);
    const deals = await getActiveDeals(app);
    return {
      status: 200,
      body: { deals: deals.filter((deal) => deal.merchantId === query.merchantId) },
    };
  }

  if (req.method === 'POST' && pathname === '/api/merchant/deals') {
    const input = parse(merchantDealSchema, await parseBody(req));
    const merchant = await requireMerchantOwner(app, req, input.merchantId);
    const now = Date.now();
    const expiresAt = Date.parse(input.expiresAt);
    if (expiresAt <= now) throw new HttpError(400, 'INVALID_EXPIRY', 'Expiry must be in the future.');
    const row = await app.datastore().table('SurplusDeals').insertRow({
      MerchantId: merchant.ROWID,
      MerchantName: text(merchant, 'Name'),
      Title: input.title,
      Zone: text(merchant, 'Zone'),
      Cuisine: input.cuisine,
      Tags: JSON.stringify(input.tags),
      OriginalPrice: input.originalPrice,
      StartPrice: input.startPrice,
      FloorPrice: input.dynamicPricing ? input.floorPrice : input.startPrice,
      Quantity: input.quantity,
      AvailableStock: input.quantity,
      StartsAt: new Date(now).toISOString(),
      ExpiresAt: input.expiresAt,
      CO2Kg: input.co2Kg,
      HygieneScore: numberValue(merchant, 'HygieneScore'),
      Status: 'ACTIVE',
    });
    return { status: 201, body: { deal: mapDeal(toDataRow(row, 'SurplusDeals'), now) } };
  }

  if (req.method === 'GET' && pathname === '/api/merchant/orders') {
    const query = parse(merchantOrdersQuerySchema, Object.fromEntries(url.searchParams));
    await requireMerchantOwner(app, req, query.merchantId);
    const orders = await getRows(app, 'Orders');
    const merchantOrders = orders.flatMap((row) => {
      const items = parseOrderItems(row).filter((item) => item.merchantId === query.merchantId);
      if (items.length === 0) return [];
      return [{
        id: row.ROWID,
        orderCode: text(row, 'OrderCode'),
        status: rowStatus(row),
        fulfillment: text(row, 'Fulfillment'),
        total: numberValue(row, 'Total'),
        items,
      }];
    });
    return { status: 200, body: { orders: merchantOrders } };
  }

  const orderPath = pathname.match(/^\/api\/merchant\/orders\/(\d+)$/);
  if (req.method === 'PATCH' && orderPath) {
    const input = parse(orderStatusSchema, await parseBody(req));
    await requireMerchantOwner(app, req, input.merchantId);
    const order = toDataRow(
      await app.datastore().table('Orders').getRow(orderPath[1]),
      'Orders',
    );
    if (!parseOrderItems(order).some((item) => item.merchantId === input.merchantId)) {
      throw new HttpError(404, 'ORDER_NOT_FOUND', 'Order was not found for this merchant.');
    }
    const updated = await app.datastore().table('Orders').updateRow({
      ROWID: order.ROWID,
      Status: input.status,
    });
    return { status: 200, body: { order: toDataRow(updated, 'Orders') } };
  }

  if (req.method === 'POST' && pathname === '/api/admin/seed') {
    parse(emptyBodySchema, await parseBody(req));
    const expectedToken = process.env.SAVEBITE_SEED_TOKEN;
    const providedToken = req.headers['x-seed-token'];
    if (!expectedToken) {
      throw new HttpError(503, 'SEED_DISABLED', 'Set SAVEBITE_SEED_TOKEN to enable local database seeding.');
    }
    if (typeof providedToken !== 'string' || providedToken !== expectedToken) {
      throw new HttpError(403, 'SEED_FORBIDDEN', 'The seed token is invalid.');
    }
    return { status: 200, body: await seedDatabase(app) };
  }

  throw new HttpError(404, 'NOT_FOUND', 'API route was not found.');
}

function allowConfiguredOrigin(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin ?? '';
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Seed-Token');
    res.setHeader('Vary', 'Origin');
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

module.exports = async (
  ...args:
    | [req: IncomingMessage, res: ServerResponse]
    | [runtimeApp: CatalystApp, context: unknown, req: IncomingMessage, res: ServerResponse]
): Promise<void> => {
  const [runtimeApp, req, res] = args.length === 2
    ? [catalyst.initialize({ headers: args[0].headers }, { scope: 'admin' }), args[0], args[1]]
    : [args[0], args[2], args[3]];

  allowConfiguredOrigin(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const pathname = url.pathname.replace(/^\/execute(?=\/|$)/, '') || '/';
    const response = await route(runtimeApp, req, url, pathname);
    sendJson(res, response.status, response.body);
  } catch (error) {
    if (error instanceof ZodError) {
      sendJson(res, 400, {
        error: 'VALIDATION_ERROR',
        message: 'Request data did not pass validation.',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
      return;
    }
    if (error instanceof HttpError) {
      sendJson(res, error.status, { error: error.code, message: error.message });
      return;
    }

    const requestId = randomBytes(6).toString('hex');
    console.error(JSON.stringify({
      event: 'savebite_api_error',
      requestId,
      method: req.method,
      url: req.url,
      error: errorMessage(error),
      stack: error instanceof Error ? error.stack : undefined,
    }));
    sendJson(res, 500, {
      error: 'INTERNAL_ERROR',
      message: 'The request could not be completed.',
      requestId,
    });
  }
};
