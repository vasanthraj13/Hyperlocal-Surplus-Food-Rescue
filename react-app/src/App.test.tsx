import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import App from './App';

const deal = {
  id: '22568000000001',
  merchantId: '22568000000002',
  zone: 'Alipore',
  merchant: 'Annalakshmi Tiffin',
  title: 'South Indian Protein Tiffin',
  cuisine: 'South Indian',
  tags: ['Veg', 'High-Protein'],
  originalPrice: 340,
  startPrice: 240,
  price: 168,
  floorPrice: 120,
  stock: 5,
  startsAt: '2026-01-01T10:00:00.000Z',
  expiresAt: '2027-01-01T10:00:00.000Z',
  co2Kg: 2.6,
  hygieneScore: 4.8,
};

const cartItem = {
  id: '22568000000003',
  dealId: deal.id,
  merchantId: deal.merchantId,
  title: deal.title,
  merchant: deal.merchant,
  quantity: 1,
  unitPrice: deal.price,
  lockExpiresAt: '2027-01-01T10:05:00.000Z',
  originalPrice: deal.originalPrice,
  co2Kg: deal.co2Kg,
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubGlobal('simmerCatalystReady', Promise.resolve());
  fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    let payload: unknown = {};
    if (url.includes('/api/deals')) payload = { deals: [deal] };
    else if (url.includes('/api/merchants')) payload = { merchants: [] };
    else if (url.includes('/api/merchant/access')) {
      payload = { userId: 'user-1', email: 'chef@example.test', status: 'none', merchants: [], requests: [] };
    }
    else if (url.includes('/api/cart/lock')) payload = { items: [cartItem] };
    else if (url.includes('/api/cart')) payload = { items: [] };
    else if (url.includes('/api/ai-concierge')) payload = { answer: 'One active result.', matches: [deal] };
    return new Response(JSON.stringify(payload), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Simmer kitchen almanac', () => {
  test('renders database-backed active dishes in the editorial ledger', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: /on the menu now/i })).toBeTruthy();
    expect(await screen.findByText('South Indian Protein Tiffin')).toBeTruthy();
  });

  test('opens the kitchen chit from the expo rail', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /kitchen ticket/i }));
    await waitFor(() => expect(screen.getByText('SIMMER · KITCHEN CHIT')).toBeTruthy());
  });

  test('locks stock through the existing cart API from a ledger row', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /add · ₹168/i }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/api/cart/lock'),
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  test('sends a raw Catalyst token to protected merchant access routes', async () => {
    vi.stubGlobal('catalyst', {
      auth: {
        isUserAuthenticated: vi.fn().mockResolvedValue({
          content: { user_id: 'user-1', email_id: 'chef@example.test' },
        }),
        generateAuthToken: vi.fn().mockResolvedValue({ access_token: 'simmer-test-token' }),
        signIn: vi.fn(),
        signUp: vi.fn(),
        signOut: vi.fn(),
      },
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /merchant pass/i }));
    expect(await screen.findByText('CATALYST USER ID')).toBeTruthy();

    const accessRequest = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/merchant/access'));
    expect(accessRequest).toBeTruthy();
    expect(new Headers(accessRequest?.[1]?.headers).get('Authorization')).toBe('simmer-test-token');
  });

  test('waits for Catalyst initialization before checking merchant authentication', async () => {
    let finishInitialization!: () => void;
    const readiness = new Promise<void>((resolve) => {
      finishInitialization = resolve;
    });
    const isUserAuthenticated = vi.fn().mockResolvedValue({
      content: { user_id: 'user-1', email_id: 'chef@example.test' },
    });
    vi.stubGlobal('simmerCatalystReady', readiness);
    vi.stubGlobal('catalyst', {
      auth: {
        isUserAuthenticated,
        generateAuthToken: vi.fn().mockResolvedValue({ access_token: 'simmer-test-token' }),
        signIn: vi.fn(),
        signUp: vi.fn(),
        signOut: vi.fn(),
      },
    });

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /merchant pass/i }));
    expect(isUserAuthenticated).not.toHaveBeenCalled();

    finishInitialization();
    await waitFor(() => expect(isUserAuthenticated).toHaveBeenCalled());
  });
});
