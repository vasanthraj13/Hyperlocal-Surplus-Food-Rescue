import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import './App.css';

const ThermalStage = lazy(() => import('./ThermalStage'));

type Deal = {
  id: string;
  merchantId: string;
  zone: string;
  merchant: string;
  title: string;
  cuisine: string;
  tags: string[];
  originalPrice: number;
  startPrice: number;
  price: number;
  floorPrice: number;
  stock: number;
  startsAt: string;
  expiresAt: string;
  co2Kg: number;
  hygieneScore: number;
};

type DealMatch = Pick<Deal, 'id' | 'title' | 'merchant' | 'zone' | 'cuisine' | 'tags' | 'price' | 'expiresAt'>;

type Merchant = {
  id: string;
  name: string;
  zone: string;
  cuisine: string;
  address: string;
  hygieneScore: number;
  closingAt: string;
  description: string;
};

type CartItem = {
  id: string;
  dealId: string;
  merchantId: string;
  title: string;
  merchant: string;
  quantity: number;
  unitPrice: number;
  lockExpiresAt: string;
  originalPrice: number;
  co2Kg: number;
};

type MerchantOrder = {
  id: string;
  orderCode: string;
  status: string;
  fulfillment: string;
  total: number;
  items: Array<{ title: string; quantity: number; unitPrice: number }>;
};

type AuthUser = {
  user_id: string;
  email_id: string;
  first_name?: string;
  last_name?: string;
};

type MerchantAccess = {
  userId: string;
  email: string;
  status: 'approved' | 'pending' | 'none';
  merchants: Merchant[];
  requests: Array<{
    id: string;
    merchantId: string;
    merchantName: string;
    status: string;
    requestedAt: string;
  }>;
};

type OrderConfirmation = {
  orderCode: string;
  total: number;
  savings: number;
  meals: number;
};

const API_BASE = import.meta.env.VITE_API_BASE
  || (import.meta.env.DEV ? 'http://localhost:3000/server/savebite_api/execute' : '');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function apiFetch<T>(
  path: string,
  init?: RequestInit,
  authenticated = false,
): Promise<T> {
  if (!API_BASE) {
    throw new Error('The Simmer API URL is not configured. Set VITE_API_BASE and rebuild the Slate app.');
  }

  const headers = new Headers(init?.headers);
  if (init?.body === undefined) {
    headers.delete('Content-Type');
  } else {
    headers.set('Content-Type', 'application/json');
  }

  if (authenticated) {
    await window.simmerCatalystReady;
    const sdk = window.catalyst;
    if (!sdk?.auth) throw new Error('Catalyst Authentication is not available on this page.');
    await sdk.auth.isUserAuthenticated();
    const token = await sdk.auth.generateAuthToken();
    headers.set('Authorization', token.access_token);
  }

  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const raw = await response.text();
  let payload: unknown = {};
  if (raw) {
    try {
      payload = JSON.parse(raw) as unknown;
    } catch {
      throw new Error(`The Simmer API returned a non-JSON response (HTTP ${response.status}).`);
    }
  }
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.message === 'string'
      ? payload.message
      : `Simmer API request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }
  return payload as T;
}

function initialCartId(): string {
  const saved = window.localStorage?.getItem('simmer-cart-id');
  if (saved) return saved;
  const created = typeof window.crypto.randomUUID === 'function'
    ? window.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  window.localStorage?.setItem('simmer-cart-id', created);
  return created;
}

function persistCartId(cartId: string): void {
  window.localStorage?.setItem('simmer-cart-id', cartId);
}

function countdown(expiresAt: string, now: number): string {
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(expiry)) return '--:--';
  const totalSeconds = Math.max(0, Math.floor((expiry - now) / 1000));
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function rupees(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function dateTimeLocalAfter(minutes: number): string {
  const local = new Date(Date.now() + minutes * 60_000 - new Date().getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function progressToFloor(deal: Deal, now: number): number {
  const priceRange = deal.startPrice - deal.floorPrice;
  const priceProgress = priceRange > 0
    ? (deal.startPrice - deal.price) / priceRange
    : 0;
  const start = Date.parse(deal.startsAt);
  const expiry = Date.parse(deal.expiresAt);
  const timeProgress = Number.isFinite(start) && expiry > start
    ? (now - start) / (expiry - start)
    : 0;
  return Math.min(1, Math.max(0, priceProgress, timeProgress));
}

function CartTicket({
  cart,
  cartTotal,
  cartSaved,
  cartCo2,
  nearestLock,
  now,
  fulfillment,
  setFulfillment,
  onCheckout,
  busy,
  orderConfirmed,
  onNext,
  open,
  onToggle,
}: {
  cart: CartItem[];
  cartTotal: number;
  cartSaved: number;
  cartCo2: number;
  nearestLock: string | null;
  now: number;
  fulfillment: 'pickup' | 'delivery';
  setFulfillment: (value: 'pickup' | 'delivery') => void;
  onCheckout: () => void;
  busy: boolean;
  orderConfirmed: OrderConfirmation | null;
  onNext: () => void;
  open: boolean;
  onToggle: () => void;
}) {
  const passCode = orderConfirmed?.orderCode.split('-').pop() ?? '';

  return (
    <aside className={`ticket-rail ${open ? 'ticket-open' : ''}`} aria-label="Kitchen order ticket">
      <button className="mobile-ticket-toggle" onClick={onToggle} aria-expanded={open}>
        {orderConfirmed ? 'Your kitchen pass' : `Your ticket · ${cart.reduce((sum, item) => sum + item.quantity, 0)} portions`}
        <span>{open ? '−' : '+'}</span>
      </button>
      <div className="ticket-paper">
        <div className="ticket-perforation" aria-hidden="true" />
        <div className="ticket-heading">
          <span>SIMMER · KITCHEN CHIT</span>
          <strong>{orderConfirmed ? 'RECEIPT' : 'ORDER TICKET'}</strong>
          <small>{new Date(now).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · TABLE 01</small>
        </div>
        {orderConfirmed ? (
          <div className="pickup-pass" role="status">
            <p>ORDER CONFIRMED</p>
            <span>YOUR KITCHEN PASS</span>
            <strong>{passCode}</strong>
            <small>{rupees(orderConfirmed.total)} · {orderConfirmed.meals} portion{orderConfirmed.meals === 1 ? '' : 's'}</small>
            <p className="pass-note">Show this six-character pickup code at the partner kitchen.</p>
            <button className="ink-button copper-button" onClick={onNext}>Tear off · keep rescuing</button>
          </div>
        ) : (
          <>
            <div className="ticket-lock">
              <span>STOCK LOCK · 05:00</span>
              <strong>LOCKED FOR {nearestLock ? countdown(nearestLock, now) : '05:00'}</strong>
            </div>
            <div className="ticket-lines">
              {cart.length ? cart.map((item) => (
                <div className="ticket-line" key={item.id}>
                  <div><strong>{item.quantity} × {item.title}</strong><small>{item.merchant}</small></div>
                  <b>{rupees(item.unitPrice * item.quantity)}</b>
                </div>
              )) : <p className="ticket-empty">No portions on the pass yet. Pin a dish from the ledger.</p>}
            </div>
            <div className="fulfillment-switch" aria-label="Choose fulfillment">
              <button className={fulfillment === 'pickup' ? 'selected' : ''} onClick={() => setFulfillment('pickup')}>PICK UP</button>
              <button className={fulfillment === 'delivery' ? 'selected' : ''} onClick={() => setFulfillment('delivery')}>LOCAL DROP</button>
            </div>
            <div className="ticket-totals">
              <div><span>Kitchen total</span><strong>{rupees(cartTotal)}</strong></div>
              <div><span>Saved from waste</span><strong>{rupees(cartSaved)}</strong></div>
              <div><span>CO₂ prevented</span><strong>{cartCo2.toFixed(1)} kg</strong></div>
            </div>
            <button
              className="ink-button copper-button"
              disabled={!cart.length || busy}
              onClick={onCheckout}
            >
              {busy ? 'Securing the pass…' : `Confirm ticket · ${rupees(cartTotal)}`}
            </button>
            <p className="ticket-footnote">Five-minute stock hold · payment handled at kitchen</p>
          </>
        )}
        <div className="ticket-perforation ticket-perforation-bottom" aria-hidden="true" />
      </div>
    </aside>
  );
}

export default function App() {
  const [deals, setDeals] = useState<Deal[]>([]);
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartId, setCartId] = useState(initialCartId);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(true);
  const [cartBusy, setCartBusy] = useState(false);
  const [conciergeBusy, setConciergeBusy] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [conciergeAnswer, setConciergeAnswer] = useState('Tell the kitchen what you are craving, your budget, or dietary needs.');
  const [matches, setMatches] = useState<DealMatch[]>([]);
  const [merchantMode, setMerchantMode] = useState(false);
  const [activeZone, setActiveZone] = useState('All kitchens');
  const [activeDealId, setActiveDealId] = useState('');
  const [stageLifted, setStageLifted] = useState(false);
  const [fulfillment, setFulfillment] = useState<'pickup' | 'delivery'>('pickup');
  const [orderConfirmed, setOrderConfirmed] = useState<OrderConfirmation | null>(null);
  const [sessionImpact, setSessionImpact] = useState({ meals: 0, saved: 0, co2: 0 });
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [merchantAccess, setMerchantAccess] = useState<MerchantAccess | null>(null);
  const [merchantAccessLoading, setMerchantAccessLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void window.simmerCatalystReady.catch((authError: unknown) => {
      if (active) {
        setError(authError instanceof Error ? authError.message : 'Catalyst Authentication could not be initialized.');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [dealResult, merchantResult, cartResult] = await Promise.all([
          apiFetch<{ deals: Deal[] }>('/api/deals'),
          apiFetch<{ merchants: Merchant[] }>('/api/merchants'),
          apiFetch<{ items: CartItem[] }>(`/api/cart?cartId=${encodeURIComponent(cartId)}`),
        ]);
        if (!active) return;
        setDeals(dealResult.deals);
        setMerchants(merchantResult.merchants);
        setCart(cartResult.items);
        setError('');
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Simmer could not load its rescue network.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    const clockTimer = window.setInterval(() => setNow(Date.now()), 1000);
    const refreshTimer = window.setInterval(() => {
      void apiFetch<{ deals: Deal[] }>('/api/deals')
        .then((result) => {
          if (active) setDeals(result.deals);
        })
        .catch((refreshError: unknown) => {
          if (active) setError(refreshError instanceof Error ? refreshError.message : 'Could not refresh the active menu.');
        });
    }, 20_000);

    return () => {
      active = false;
      window.clearInterval(clockTimer);
      window.clearInterval(refreshTimer);
    };
  }, [cartId]);

  const zones = useMemo(() => Array.from(new Set(deals.map((deal) => deal.zone))).sort(), [deals]);
  const visibleDeals = deals.filter((deal) => activeZone === 'All kitchens' || deal.zone === activeZone);
  const selectedDeal = visibleDeals.find((deal) => deal.id === activeDealId) ?? visibleDeals[0] ?? deals[0];
  const ticketCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const cartSaved = cart.reduce((sum, item) => sum + Math.max(0, item.originalPrice - item.unitPrice) * item.quantity, 0);
  const cartCo2 = cart.reduce((sum, item) => sum + item.co2Kg * item.quantity, 0);
  const nearestLock = cart.reduce<string | null>((nearest, item) => {
    if (!nearest || Date.parse(item.lockExpiresAt) < Date.parse(nearest)) return item.lockExpiresAt;
    return nearest;
  }, null);
  const urgency = selectedDeal ? progressToFloor(selectedDeal, now) : 0;

  function changeZone(zone: string): void {
    setActiveZone(zone);
    const nextDeal = deals.find((deal) => zone === 'All kitchens' || deal.zone === zone);
    setActiveDealId(nextDeal?.id ?? '');
    setStageLifted(Boolean(nextDeal));
  }

  async function refreshCart(): Promise<void> {
    const result = await apiFetch<{ items: CartItem[] }>(`/api/cart?cartId=${encodeURIComponent(cartId)}`);
    setCart(result.items);
  }

  async function lockDeals(items: Array<{ id: string }>): Promise<void> {
    if (cartBusy || items.length === 0) return;
    setCartBusy(true);
    try {
      const result = await apiFetch<{ items: CartItem[] }>('/api/cart/lock', {
        method: 'POST',
        body: JSON.stringify({
          cartId,
          items: items.map((item) => ({ dealId: item.id, quantity: 1 })),
        }),
      });
      setCart(result.items);
      setTicketOpen(true);
      setOrderConfirmed(null);
      setError('');
    } catch (lockError) {
      setError(lockError instanceof Error ? lockError.message : 'Could not reserve the selected food.');
    } finally {
      setCartBusy(false);
    }
  }

  async function showTicket(): Promise<void> {
    setTicketOpen((open) => !open);
    try {
      await refreshCart();
      setError('');
    } catch (cartError) {
      setError(cartError instanceof Error ? cartError.message : 'Could not refresh the kitchen ticket.');
    }
  }

  async function submitConcierge(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!prompt.trim() || conciergeBusy) return;
    setConciergeBusy(true);
    try {
      const result = await apiFetch<{ answer: string; matches: DealMatch[] }>('/api/ai-concierge', {
        method: 'POST',
        body: JSON.stringify({ prompt }),
      });
      setConciergeAnswer(result.answer);
      setMatches(result.matches);
      if (result.matches[0]) setActiveDealId(result.matches[0].id);
      setError('');
    } catch (conciergeError) {
      setError(conciergeError instanceof Error ? conciergeError.message : 'The Chef’s Pass could not search active dishes.');
    } finally {
      setConciergeBusy(false);
    }
  }

  async function checkout(): Promise<void> {
    if (cartBusy || cart.length === 0) return;
    setCartBusy(true);
    try {
      const result = await apiFetch<{
        orderCode: string;
        total: number;
        savings: number;
      }>('/api/orders/checkout', {
        method: 'POST',
        body: JSON.stringify({ cartId, fulfillment }),
      });
      const meals = ticketCount;
      setOrderConfirmed({ ...result, meals });
      setSessionImpact((impact) => ({
        meals: impact.meals + meals,
        saved: impact.saved + result.savings,
        co2: impact.co2 + cartCo2,
      }));
      setCart([]);
      const nextCartId = typeof window.crypto.randomUUID === 'function'
        ? window.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      persistCartId(nextCartId);
      setCartId(nextCartId);
      setError('');
    } catch (checkoutError) {
      setError(checkoutError instanceof Error ? checkoutError.message : 'Checkout could not be completed.');
    } finally {
      setCartBusy(false);
    }
  }

  async function openMerchantStudio(): Promise<void> {
    setMerchantMode(true);
    setMerchantAccessLoading(true);
    try {
      await window.simmerCatalystReady;
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Catalyst Authentication could not be initialized.');
      setMerchantAccessLoading(false);
      return;
    }

    const sdk = window.catalyst;
    if (!sdk?.auth) {
      setError('Catalyst Authentication is not available on this page.');
      setMerchantAccessLoading(false);
      return;
    }

    try {
      const result = await sdk.auth.isUserAuthenticated();
      setAuthUser(result.content);
    } catch {
      setAuthUser(null);
      setMerchantAccess(null);
      setMerchantAccessLoading(false);
      return;
    }

    try {
      const access = await apiFetch<MerchantAccess>('/api/merchant/access', undefined, true);
      setMerchantAccess(access);
      setError('');
    } catch (studioError) {
      setMerchantAccess(null);
      setError(studioError instanceof Error ? studioError.message : 'Kitchen access could not be verified.');
    } finally {
      setMerchantAccessLoading(false);
    }
  }

  async function requestMerchantAccess(merchantId: string): Promise<void> {
    try {
      await apiFetch('/api/merchant/access-request', {
        method: 'POST',
        body: JSON.stringify({ merchantId }),
      }, true);
      const access = await apiFetch<MerchantAccess>('/api/merchant/access', undefined, true);
      setMerchantAccess(access);
      setError('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'The kitchen pass request could not be sent.');
    }
  }

  function signOut(): void {
    if (!window.catalyst?.auth) return;
    window.sessionStorage.setItem('simmer-signed-out', 'true');
    window.catalyst.auth.signOut(window.location.origin);
    setAuthUser(null);
    setMerchantAccess(null);
    setMerchantMode(false);
  }

  function startNextRescue(): void {
    setOrderConfirmed(null);
    setTicketOpen(false);
  }

  const edition = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(now));

  return (
    <main className="simmer-app">
      <header className="expo-rail">
        <div className="masthead-top">
          <button className="wordmark" onClick={() => setMerchantMode(false)} aria-label="Simmer home">SIMMER<span>®</span></button>
          <div className="edition-line">
            <span>THE NEIGHBOURHOOD KITCHEN ALMANAC</span>
            <span>EDITION · {edition.toUpperCase()}</span>
          </div>
          <label className="zone-selector">
            <span>NEIGHBOURHOOD</span>
            <select value={activeZone} onChange={(event) => changeZone(event.target.value)}>
              <option>All kitchens</option>
              {zones.map((zone) => <option key={zone}>{zone}</option>)}
            </select>
          </label>
        </div>
        <div className="masthead-bottom">
          <div className="telemetry-stamps" aria-label="Your rescue impact this visit">
            <div><span>MEALS RESCUED</span><strong>{sessionImpact.meals.toString().padStart(2, '0')}</strong></div>
            <div><span>₹ SAVED</span><strong>{rupees(sessionImpact.saved)}</strong></div>
            <div><span>CO₂ PREVENTED</span><strong>{sessionImpact.co2.toFixed(1)} KG</strong></div>
            <small>THIS VISIT</small>
          </div>
          <nav className="expo-nav" aria-label="Primary">
            <button className={!merchantMode ? 'current' : ''} onClick={() => setMerchantMode(false)}>THE MENU</button>
            <button className={merchantMode ? 'current' : ''} onClick={() => void openMerchantStudio()}>MERCHANT PASS</button>
            <button className="ticket-nav" onClick={() => void showTicket()}>
              KITCHEN TICKET <span>{ticketCount}</span>
            </button>
          </nav>
        </div>
      </header>

      {error && <div className="api-alert" role="alert">{error}</div>}

      {merchantMode ? (
        <MerchantStudio
          authUser={authUser}
          access={merchantAccess}
          accessLoading={merchantAccessLoading}
          merchants={merchants}
          onRequestAccess={(merchantId) => void requestMerchantAccess(merchantId)}
          onSignOut={signOut}
        />
      ) : (
        <>
          <section className="hero-spread">
            <div className="hero-editorial">
              <p className="section-index"><span>01</span> THE RESCUE NETWORK <i /></p>
              <h1>Good food<br />deserves a <em>second<br />service.</em></h1>
              <p className="hero-intro">A neighbourhood menu of surplus dishes, priced to simmer down as the kitchen closes.</p>
              <div className="hero-footnote">
                <span>LIVE FROM {zones.length || 6} KITCHENS</span>
                <span>{deals.length} ACTIVE DISHES · UPDATED EVERY 20 SEC</span>
              </div>
            </div>
            <div className="stage-wrap">
              <Suspense fallback={<div className="stage-canvas webgl-fallback">WARMING THE COPPER STAGE…</div>}>
                <ThermalStage lifted={stageLifted} urgency={urgency} />
              </Suspense>
              <div className="stage-caption">
                <div><span>THE THERMAL STAGE</span><strong>{selectedDeal?.merchant ?? 'Today’s rescue menu'}</strong></div>
                <p>{selectedDeal ? `${selectedDeal.zone} · ${countdown(selectedDeal.expiresAt, now)} LEFT` : 'Turn the pass to explore'}</p>
              </div>
              <span className="stage-index">S–01 / LIVE</span>
            </div>
          </section>

          <section className="chef-pass" aria-labelledby="chef-pass-title">
            <div className="chef-pass-label">
              <span className="section-index"><span>02</span> CHEF’S PASS</span>
              <h2 id="chef-pass-title">A note for the kitchen.</h2>
            </div>
            <form className="chef-note" onSubmit={(event) => void submitConcierge(event)}>
              <label className="sr-only" htmlFor="chef-note-input">What are you craving?</label>
              <textarea
                id="chef-note-input"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="Tell the kitchen what you’re craving, your budget, or dietary needs…"
                maxLength={500}
                rows={2}
              />
              <div className="chef-note-footer">
                <span>{conciergeBusy ? 'CHECKING ACTIVE DATABASE DEALS…' : conciergeAnswer}</span>
                <button className="ink-button copper-button" type="submit" disabled={conciergeBusy || !prompt.trim()}>
                  {conciergeBusy ? 'READING…' : 'ASK THE KITCHEN ↗'}
                </button>
              </div>
            </form>
            <div className="chef-suggestions">
              <span>TRY A NOTE</span>
              <button onClick={() => setPrompt('Vegetarian high-protein dinner under ₹180')}>VEG · HIGH PROTEIN</button>
              <button onClick={() => setPrompt('South Indian dinner expiring soon')}>SOUTH INDIAN · SOON</button>
              {matches.length > 0 && (
                <button className="pin-bundle" disabled={cartBusy} onClick={() => void lockDeals(matches)}>
                  PIN BUNDLE TO TICKET · {matches.length}
                </button>
              )}
            </div>
          </section>

          <section className="menu-ledger" aria-labelledby="ledger-title">
            <div className="ledger-heading">
              <div>
                <p className="section-index"><span>03</span> THE SIMMER FLAME LEDGER</p>
                <h2 id="ledger-title">On the menu <em>now</em></h2>
              </div>
              <div className="ledger-meta">
                <span>{visibleDeals.length.toString().padStart(2, '0')} DISHES</span>
                <span>ZONE · {activeZone.toUpperCase()}</span>
              </div>
            </div>
            <div className="ledger-columns" aria-hidden="true">
              <span>THERMAL DIAL</span><span>THE DISH · KITCHEN</span><span>SIMMER / FLOOR</span><span>PORTIONS</span>
            </div>
            {loading && <p className="empty-state">Reading the kitchen pass…</p>}
            {!loading && visibleDeals.length === 0 && (
              <p className="empty-state">
                {deals.length ? 'No active dishes in this neighbourhood right now.' : 'No active database dishes yet. Seed the Development tables to bring the rescue menu online.'}
              </p>
            )}
            {visibleDeals.map((deal, index) => {
              const matched = matches.some((match) => match.id === deal.id);
              const progress = progressToFloor(deal, now);
              return (
                <article
                  className={`ledger-row ${matched ? 'matched-row' : ''} ${selectedDeal?.id === deal.id ? 'selected-row' : ''}`}
                  key={deal.id}
                  tabIndex={0}
                  onMouseEnter={() => { setActiveDealId(deal.id); setStageLifted(true); }}
                  onMouseLeave={() => { setActiveDealId(''); setStageLifted(false); }}
                  onFocus={() => { setActiveDealId(deal.id); setStageLifted(true); }}
                  onBlur={() => { setActiveDealId(''); setStageLifted(false); }}
                >
                  <div className="thermal-dial" aria-label={`${Math.round(progress * 100)} percent to floor price`}>
                    <div className="dial-ring" style={{ background: `conic-gradient(#c84b24 ${progress * 360}deg, #d5cec0 0deg)` }}>
                      <span>{Math.round(progress * 100)}<small>%</small></span>
                    </div>
                    <small>TO FLOOR</small>
                  </div>
                  <div className="dish-copy">
                    <div className="dish-kicker"><span>{String(index + 1).padStart(2, '0')}</span>{deal.zone} · {deal.cuisine}</div>
                    <h3>{deal.title}</h3>
                    <p>{deal.merchant} <span>·</span> {deal.hygieneScore.toFixed(1)} VERIFIED</p>
                    <div className="diet-stamps">
                      {deal.tags.map((tag) => <span key={tag}>{tag.toUpperCase()}</span>)}
                      <span className="green-stamp">{deal.co2Kg.toFixed(1)} KG CO₂</span>
                    </div>
                  </div>
                  <div className="dish-price">
                    <span className="countdown">{countdown(deal.expiresAt, now)} <small>LEFT</small></span>
                    <div><strong>{rupees(deal.price)}</strong><del>{rupees(deal.originalPrice)}</del></div>
                    <small>FLOOR {rupees(deal.floorPrice)}</small>
                  </div>
                  <div className="dish-action">
                    <span className={deal.stock <= 3 ? 'portion-stamp low' : 'portion-stamp'}>
                      {deal.stock} PORTION{deal.stock === 1 ? '' : 'S'} LEFT
                    </span>
                    <button
                      className="ink-button"
                      disabled={cartBusy || deal.stock < 1}
                      onClick={() => void lockDeals([deal])}
                    >
                      {cartBusy ? 'HOLDING…' : `ADD · ${rupees(deal.price)}`}
                    </button>
                  </div>
                </article>
              );
            })}
            <div className="ledger-colophon">
              <span>SIMMER · THE NEIGHBOURHOOD KITCHEN ALMANAC</span>
              <span>PRICES DECAY LINEARLY · STOCK HELD FOR 05:00</span>
            </div>
          </section>
        </>
      )}

      <CartTicket
        cart={cart}
        cartTotal={cartTotal}
        cartSaved={cartSaved}
        cartCo2={cartCo2}
        nearestLock={nearestLock}
        now={now}
        fulfillment={fulfillment}
        setFulfillment={setFulfillment}
        onCheckout={() => void checkout()}
        busy={cartBusy}
        orderConfirmed={orderConfirmed}
        onNext={startNextRescue}
        open={ticketOpen}
        onToggle={() => setTicketOpen((open) => !open)}
      />

      <footer className="app-footer">
        <span>SIMMER · GOOD FOOD, SECOND SERVICE.</span>
        <span>BUILT FOR THE NEIGHBOURHOOD · EST. 2025</span>
      </footer>
    </main>
  );
}

function MerchantStudio({
  authUser,
  access,
  accessLoading,
  merchants,
  onRequestAccess,
  onSignOut,
}: {
  authUser: AuthUser | null;
  access: MerchantAccess | null;
  accessLoading: boolean;
  merchants: Merchant[];
  onRequestAccess: (merchantId: string) => void;
  onSignOut: () => void;
}) {
  const [selectedMerchantId, setSelectedMerchantId] = useState('');
  const [requestMerchantId, setRequestMerchantId] = useState('');
  const [signupBusy, setSignupBusy] = useState(false);
  const [signupMessage, setSignupMessage] = useState('');
  const [signupError, setSignupError] = useState('');
  const [signup, setSignup] = useState({ firstName: '', lastName: '', email: '' });
  const [title, setTitle] = useState('Today’s Evening Tiffin Box');
  const [cuisine, setCuisine] = useState('South Indian');
  const [tags, setTags] = useState('Veg, High-Protein');
  const [originalPrice, setOriginalPrice] = useState(340);
  const [startPrice, setStartPrice] = useState(168);
  const [floorPrice, setFloorPrice] = useState(120);
  const [quantity, setQuantity] = useState(12);
  const [expiresAt, setExpiresAt] = useState(() => dateTimeLocalAfter(75));
  const [co2Kg, setCo2Kg] = useState(2.4);
  const [dynamicPricing, setDynamicPricing] = useState(true);
  const [published, setPublished] = useState('');
  const [studioError, setStudioError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [orders, setOrders] = useState<MerchantOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  useEffect(() => {
    if (!selectedMerchantId && access?.merchants[0]) setSelectedMerchantId(access.merchants[0].id);
    if (!requestMerchantId && merchants[0]) setRequestMerchantId(merchants[0].id);
  }, [access, merchants, requestMerchantId, selectedMerchantId]);

  useEffect(() => {
    const merchant = access?.merchants.find((item) => item.id === selectedMerchantId);
    if (merchant) setCuisine(merchant.cuisine);
  }, [access, selectedMerchantId]);

  useEffect(() => {
    if (!authUser || !selectedMerchantId || access?.status !== 'approved') return;
    let active = true;
    setOrdersLoading(true);
    Promise.all([
      apiFetch<{ deals: Deal[] }>(`/api/merchant/deals?merchantId=${encodeURIComponent(selectedMerchantId)}`, undefined, true),
      apiFetch<{ orders: MerchantOrder[] }>(`/api/merchant/orders?merchantId=${encodeURIComponent(selectedMerchantId)}`, undefined, true),
    ]).then(([dealResult, orderResult]) => {
      if (!active) return;
      setDeals(dealResult.deals);
      setOrders(orderResult.orders);
      setStudioError('');
    }).catch((loadError: unknown) => {
      if (active) setStudioError(loadError instanceof Error ? loadError.message : 'Merchant data could not be loaded.');
    }).finally(() => {
      if (active) setOrdersLoading(false);
    });
    return () => { active = false; };
  }, [access?.status, authUser, selectedMerchantId]);

  async function register(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSignupBusy(true);
    setSignupMessage('');
    setSignupError('');
    try {
      await window.simmerCatalystReady;
      const sdk = window.catalyst;
      if (!sdk?.auth) throw new Error('Catalyst Authentication is not available on this page.');
      await sdk.auth.signUp({
        first_name: signup.firstName.trim(),
        last_name: signup.lastName.trim(),
        email_id: signup.email.trim(),
        platform_type: 'web',
        redirect_url: `${window.location.origin}/`,
      });
      setSignupMessage('Check your email for the Simmer account invitation, then return here to sign in.');
      setSignup({ firstName: '', lastName: '', email: '' });
    } catch (error) {
      setSignupError(error instanceof Error ? error.message : 'The account invitation could not be sent.');
    } finally {
      setSignupBusy(false);
    }
  }

  async function publishDeal(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!selectedMerchantId || submitting) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/merchant/deals', {
        method: 'POST',
        body: JSON.stringify({
          merchantId: selectedMerchantId,
          title,
          cuisine,
          tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
          originalPrice,
          startPrice,
          floorPrice,
          dynamicPricing,
          quantity,
          expiresAt: new Date(expiresAt).toISOString(),
          co2Kg,
        }),
      }, true);
      const [dealResult, orderResult] = await Promise.all([
        apiFetch<{ deals: Deal[] }>(`/api/merchant/deals?merchantId=${encodeURIComponent(selectedMerchantId)}`, undefined, true),
        apiFetch<{ orders: MerchantOrder[] }>(`/api/merchant/orders?merchantId=${encodeURIComponent(selectedMerchantId)}`, undefined, true),
      ]);
      setDeals(dealResult.deals);
      setOrders(orderResult.orders);
      setPublished('Deal stamped onto the live neighbourhood menu.');
      setStudioError('');
    } catch (publishError) {
      setStudioError(publishError instanceof Error ? publishError.message : 'The deal could not be published.');
    } finally {
      setSubmitting(false);
    }
  }

  async function updateOrder(orderId: string, status: string): Promise<void> {
    try {
      await apiFetch(`/api/merchant/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ merchantId: selectedMerchantId, status }),
      }, true);
      const result = await apiFetch<{ orders: MerchantOrder[] }>(
        `/api/merchant/orders?merchantId=${encodeURIComponent(selectedMerchantId)}`,
        undefined,
        true,
      );
      setOrders(result.orders);
      setStudioError('');
    } catch (updateError) {
      setStudioError(updateError instanceof Error ? updateError.message : 'Order status could not be updated.');
    }
  }

  if (!authUser) {
    return (
      <section className="merchant-page">
        <div className="merchant-page-heading">
          <p className="section-index"><span>04</span> BACK OF HOUSE</p>
          <h1>Kitchen pass <em>studio</em></h1>
          <p>Sign in with an approved Simmer account. Public signup requests access; kitchen ownership is assigned by a project administrator.</p>
        </div>
        <div className="auth-board">
          <div className="auth-note">
            <span>01 · PARTNER ACCOUNT</span>
            <h2>Sign in at the pass.</h2>
            <p>Only the Catalyst account assigned to a kitchen can post surplus and stamp its incoming orders.</p>
            <div id="login-container" className="login-embed" />
            <button
              className="ink-button"
              onClick={() => {
                void window.simmerCatalystReady.then(() => {
                  if (!window.catalyst?.auth) {
                    throw new Error('Catalyst Authentication is not available on this page.');
                  }
                  window.catalyst.auth.signIn('login-container', { redirect_url: '/' });
                }).catch((authError: unknown) => {
                  setSignupError(authError instanceof Error ? authError.message : 'Catalyst Authentication could not be initialized.');
                });
              }}
            >
              OPEN SECURE SIGN IN
            </button>
            {accessLoading && <p className="auth-status">CHECKING KITCHEN PASS…</p>}
          </div>
          <form className="signup-note" onSubmit={(event) => void register(event)}>
            <span>02 · PUBLIC SIGNUP</span>
            <h2>Request an invitation.</h2>
            <p>After confirming your email, request access to a kitchen. Approval is tied to your Catalyst user ID.</p>
            <label>First name<input required autoComplete="given-name" value={signup.firstName} onChange={(event) => setSignup({ ...signup, firstName: event.target.value })} /></label>
            <label>Last name<input required autoComplete="family-name" value={signup.lastName} onChange={(event) => setSignup({ ...signup, lastName: event.target.value })} /></label>
            <label>Email<input type="email" required autoComplete="email" value={signup.email} onChange={(event) => setSignup({ ...signup, email: event.target.value })} /></label>
            <button className="ink-button copper-button" type="submit" disabled={signupBusy}>
              {signupBusy ? 'SENDING INVITATION…' : 'REQUEST ACCOUNT INVITATION'}
            </button>
            {signupMessage && <p className="published" role="status">{signupMessage}</p>}
            {signupError && <p className="studio-alert" role="alert">{signupError}</p>}
          </form>
        </div>
      </section>
    );
  }

  if (accessLoading || !access) {
    return <section className="merchant-page"><p className="empty-state">Verifying the signed-in kitchen pass…</p></section>;
  }

  if (access.status !== 'approved' || access.merchants.length === 0) {
    return (
      <section className="merchant-page">
        <div className="merchant-page-heading">
          <p className="section-index"><span>04</span> BACK OF HOUSE · {access.status.toUpperCase()}</p>
          <h1>Kitchen pass <em>studio</em></h1>
          <p>Signed in as {authUser.email_id}. Your Catalyst user ID is the approval key for this partner account.</p>
        </div>
        <div className="approval-board">
          <div className="approval-stamp">
            <span>CATALYST USER ID</span>
            <strong>{access.userId}</strong>
            <small>Keep this ID with your partner request.</small>
          </div>
          <form onSubmit={(event) => { event.preventDefault(); onRequestAccess(requestMerchantId); }}>
            <label>Choose your kitchen
              <select value={requestMerchantId} onChange={(event) => setRequestMerchantId(event.target.value)} required>
                {merchants.map((merchant) => <option key={merchant.id} value={merchant.id}>{merchant.name} · {merchant.zone}</option>)}
              </select>
            </label>
            <button className="ink-button copper-button" type="submit" disabled={!merchants.length}>
              SEND KITCHEN ACCESS REQUEST
            </button>
          </form>
          {access.requests.map((request) => (
            <p className="request-state" key={request.id}>
              {request.status} · {request.merchantName} · {new Date(request.requestedAt).toLocaleDateString('en-IN')}
            </p>
          ))}
          {access.status === 'pending' && (
            <p className="pending-note">Your request is on file. A project administrator must associate your user ID with the kitchen before the studio opens.</p>
          )}
          <button className="text-button" onClick={onSignOut}>SIGN OUT</button>
        </div>
      </section>
    );
  }

  const selectedMerchant = access.merchants.find((merchant) => merchant.id === selectedMerchantId)
    ?? access.merchants[0];

  return (
    <section className="merchant-page">
      <div className="merchant-page-heading studio-heading">
        <div>
          <p className="section-index"><span>04</span> BACK OF HOUSE · VERIFIED OWNER</p>
          <h1>Kitchen pass <em>studio</em></h1>
          <p>{authUser.email_id} · OWNER ACCESS VERIFIED BY CATALYST</p>
        </div>
        <div className="studio-controls">
          {access.merchants.length > 1 && (
            <label className="merchant-select">YOUR KITCHEN
              <select value={selectedMerchant.id} onChange={(event) => setSelectedMerchantId(event.target.value)}>
                {access.merchants.map((merchant) => <option key={merchant.id} value={merchant.id}>{merchant.name} · {merchant.zone}</option>)}
              </select>
            </label>
          )}
          <button className="text-button" onClick={onSignOut}>SIGN OUT</button>
        </div>
      </div>
      {studioError && <p className="studio-alert" role="alert">{studioError}</p>}
      <div className="studio-grid">
        <form className="publish-form" onSubmit={(event) => void publishDeal(event)}>
          <span className="section-index"><span>PASS 01</span> SURPLUS PREP</span>
          <h2>Put a dish on the pass.</h2>
          <label>Dish title<input required minLength={4} maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label>Cuisine<input required value={cuisine} onChange={(event) => setCuisine(event.target.value)} /></label>
          <div className="form-row">
            <label>Original price<input type="number" min={1} value={originalPrice} onChange={(event) => setOriginalPrice(Number(event.target.value))} /></label>
            <label>Starting simmer price<input type="number" min={1} value={startPrice} onChange={(event) => setStartPrice(Number(event.target.value))} /></label>
          </div>
          <div className="form-row">
            <label>Price floor<input type="number" min={1} value={floorPrice} onChange={(event) => setFloorPrice(Number(event.target.value))} disabled={!dynamicPricing} /></label>
            <label>Portions available<input type="number" min={1} max={500} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label>
          </div>
          <div className="form-row">
            <label>Pass closes<input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} /></label>
            <label>CO₂ rescued per portion<input type="number" min={0} step="0.1" value={co2Kg} onChange={(event) => setCo2Kg(Number(event.target.value))} /></label>
          </div>
          <label>Dietary ink stamps<input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="VEG, HIGH-PROTEIN" /></label>
          <label className="toggle-row"><span>Linear price simmer to floor</span><input type="checkbox" checked={dynamicPricing} onChange={(event) => setDynamicPricing(event.target.checked)} /></label>
          <button className="ink-button copper-button" type="submit" disabled={submitting || !selectedMerchant}>
            {submitting ? 'STAMPING…' : 'STAMP DISH ON MENU'}
          </button>
          {published && <p className="published" role="status">{published}</p>}
        </form>
        <div className="orders-panel">
          <div className="pass-section-heading"><h2>On the menu</h2><span>{deals.length.toString().padStart(2, '0')} ACTIVE</span></div>
          {deals.length === 0 && <p className="panel-empty">No active surplus dishes for this kitchen.</p>}
          {deals.map((deal) => (
            <div className="studio-deal-row" key={deal.id}>
              <div><b>{deal.title}</b><span>{deal.stock} portions · {rupees(deal.price)} · {countdown(deal.expiresAt, Date.now())}</span></div>
            </div>
          ))}
          <div className="pass-section-heading incoming-heading">
            <h2>Incoming chits</h2><span>{ordersLoading ? '…' : `${orders.length.toString().padStart(2, '0')} ORDERS`}</span>
          </div>
          {orders.length === 0 && !ordersLoading && <p className="panel-empty">No incoming orders yet.</p>}
          {orders.map((order) => {
            const nextStatus = order.status === 'CONFIRMED'
              ? 'PREPARING'
              : order.status === 'PREPARING'
                ? 'READY'
                : order.status === 'READY'
                  ? 'COMPLETED'
                  : null;
            const passLabel = order.status === 'COMPLETED'
              ? 'PICKED UP'
              : order.status === 'READY'
                ? 'ON THE PASS'
                : order.status === 'PREPARING'
                  ? 'ON THE PASS'
                  : order.status === 'CANCELLED'
                    ? 'CANCELLED'
                    : 'PREP';
            return (
              <div className="order-row" key={order.id}>
                <div><b>{order.orderCode} <span className="order-stage">{passLabel}</span></b><small>{order.fulfillment.toLowerCase()} · {order.items.map((item) => `${item.quantity} × ${item.title}`).join(', ')}</small></div>
                {nextStatus && <button className="stamp-button" onClick={() => void updateOrder(order.id, nextStatus)}>{nextStatus === 'COMPLETED' ? 'STAMP PICKED UP' : 'STAMP ON THE PASS'} →</button>}
              </div>
            );
          })}
          {selectedMerchant && <p className="studio-kitchen-note">{selectedMerchant.name} · {selectedMerchant.zone} · HYGIENE {selectedMerchant.hygieneScore.toFixed(1)}</p>}
        </div>
      </div>
    </section>
  );
}
