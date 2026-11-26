import type { DealCandidate } from './domain';

export interface MerchantSeed {
  Name: string;
  Zone: string;
  Cuisine: string;
  Address: string;
  HygieneScore: number;
  Status: string;
  ClosingAt: string;
  Description: string;
}

export interface DealSeed {
  MerchantName: string;
  Title: string;
  Zone: string;
  Cuisine: string;
  Tags: string[];
  OriginalPrice: number;
  StartPrice: number;
  FloorPrice: number;
  Quantity: number;
  CO2Kg: number;
  HygieneScore: number;
  ExpiresInMinutes: number;
}

export const seedMerchants: MerchantSeed[] = [
  {
    Name: 'Flour & Fern',
    Zone: 'Park Street',
    Cuisine: 'Bakery',
    Address: '18 Park Street, Kolkata',
    HygieneScore: 4.9,
    Status: 'ACTIVE',
    ClosingAt: '22:00',
    Description: 'Small-batch sourdough and seasonal bakes.',
  },
  {
    Name: 'Annalakshmi Tiffin',
    Zone: 'Alipore',
    Cuisine: 'South Indian',
    Address: '7 Judges Court Road, Alipore',
    HygieneScore: 4.8,
    Status: 'ACTIVE',
    ClosingAt: '21:30',
    Description: 'Fresh vegetarian tiffins prepared each evening.',
  },
  {
    Name: 'Rooted Meal Co.',
    Zone: 'Salt Lake',
    Cuisine: 'Healthy Prep',
    Address: 'BD Block, Sector 1, Salt Lake',
    HygieneScore: 4.9,
    Status: 'ACTIVE',
    ClosingAt: '21:00',
    Description: 'Balanced bowls made with locally sourced produce.',
  },
  {
    Name: 'Atlas Cafe',
    Zone: 'Ballygunge',
    Cuisine: 'Cafe',
    Address: '12 Gariahat Road, Ballygunge',
    HygieneScore: 4.7,
    Status: 'ACTIVE',
    ClosingAt: '22:30',
    Description: 'Neighbourhood cafe with a rotating lunch menu.',
  },
  {
    Name: 'Mitti Kitchen',
    Zone: 'Tollygunge',
    Cuisine: 'Bengali',
    Address: '23 Prince Anwar Shah Road, Tollygunge',
    HygieneScore: 4.8,
    Status: 'ACTIVE',
    ClosingAt: '21:00',
    Description: 'Home-style Bengali meals and seasonal thalis.',
  },
  {
    Name: 'The Bengali Table',
    Zone: 'New Town',
    Cuisine: 'Bengali',
    Address: 'AA Block, New Town',
    HygieneScore: 4.8,
    Status: 'ACTIVE',
    ClosingAt: '22:00',
    Description: 'Regional comfort food from a local family kitchen.',
  },
];

export const seedDeals: DealSeed[] = [
  { MerchantName: 'Flour & Fern', Title: 'Sourdough & Pastry Box', Zone: 'Park Street', Cuisine: 'Bakery', Tags: ['Veg', 'Allergen-Free'], OriginalPrice: 620, StartPrice: 210, FloorPrice: 140, Quantity: 8, CO2Kg: 3.8, HygieneScore: 4.9, ExpiresInMinutes: 48 },
  { MerchantName: 'Flour & Fern', Title: 'Cinnamon Morning Buns', Zone: 'Park Street', Cuisine: 'Bakery', Tags: ['Veg'], OriginalPrice: 360, StartPrice: 150, FloorPrice: 95, Quantity: 6, CO2Kg: 1.7, HygieneScore: 4.9, ExpiresInMinutes: 65 },
  { MerchantName: 'Flour & Fern', Title: 'Seeded Rye Loaf', Zone: 'Park Street', Cuisine: 'Bakery', Tags: ['Vegan', 'High-Protein'], OriginalPrice: 440, StartPrice: 185, FloorPrice: 125, Quantity: 4, CO2Kg: 2.4, HygieneScore: 4.9, ExpiresInMinutes: 82 },
  { MerchantName: 'Annalakshmi Tiffin', Title: 'South Indian Protein Tiffin', Zone: 'Alipore', Cuisine: 'South Indian', Tags: ['High-Protein', 'Veg'], OriginalPrice: 340, StartPrice: 168, FloorPrice: 120, Quantity: 10, CO2Kg: 2.6, HygieneScore: 4.8, ExpiresInMinutes: 52 },
  { MerchantName: 'Annalakshmi Tiffin', Title: 'Mini Idli Sambar Set', Zone: 'Alipore', Cuisine: 'South Indian', Tags: ['Veg', 'Jain'], OriginalPrice: 280, StartPrice: 130, FloorPrice: 90, Quantity: 7, CO2Kg: 1.8, HygieneScore: 4.8, ExpiresInMinutes: 71 },
  { MerchantName: 'Annalakshmi Tiffin', Title: 'Lemon Rice Lunch Bowl', Zone: 'Alipore', Cuisine: 'South Indian', Tags: ['Vegan', 'Jain'], OriginalPrice: 310, StartPrice: 145, FloorPrice: 100, Quantity: 5, CO2Kg: 2.0, HygieneScore: 4.8, ExpiresInMinutes: 93 },
  { MerchantName: 'Rooted Meal Co.', Title: 'Green Khichdi Bento', Zone: 'Salt Lake', Cuisine: 'Healthy Prep', Tags: ['Jain', 'Allergen-Free'], OriginalPrice: 420, StartPrice: 179, FloorPrice: 130, Quantity: 9, CO2Kg: 2.1, HygieneScore: 4.9, ExpiresInMinutes: 76 },
  { MerchantName: 'Rooted Meal Co.', Title: 'Chickpea Power Bowl', Zone: 'Salt Lake', Cuisine: 'Healthy Prep', Tags: ['Vegan', 'High-Protein'], OriginalPrice: 460, StartPrice: 195, FloorPrice: 135, Quantity: 6, CO2Kg: 2.7, HygieneScore: 4.9, ExpiresInMinutes: 104 },
  { MerchantName: 'Atlas Cafe', Title: 'Roasted Grain Lunch Box', Zone: 'Ballygunge', Cuisine: 'Cafe', Tags: ['Halal', 'High-Protein'], OriginalPrice: 390, StartPrice: 155, FloorPrice: 110, Quantity: 7, CO2Kg: 2.4, HygieneScore: 4.7, ExpiresInMinutes: 61 },
  { MerchantName: 'Atlas Cafe', Title: 'Garden Pesto Sandwich Pair', Zone: 'Ballygunge', Cuisine: 'Cafe', Tags: ['Veg'], OriginalPrice: 350, StartPrice: 145, FloorPrice: 95, Quantity: 5, CO2Kg: 1.9, HygieneScore: 4.7, ExpiresInMinutes: 89 },
  { MerchantName: 'Mitti Kitchen', Title: 'Vegetable Thali Rescue', Zone: 'Tollygunge', Cuisine: 'Bengali', Tags: ['Veg', 'Jain'], OriginalPrice: 280, StartPrice: 125, FloorPrice: 90, Quantity: 12, CO2Kg: 1.9, HygieneScore: 4.8, ExpiresInMinutes: 115 },
  { MerchantName: 'Mitti Kitchen', Title: 'Seasonal Dal & Rice Meal', Zone: 'Tollygunge', Cuisine: 'Bengali', Tags: ['Vegan', 'High-Protein'], OriginalPrice: 320, StartPrice: 138, FloorPrice: 95, Quantity: 8, CO2Kg: 2.2, HygieneScore: 4.8, ExpiresInMinutes: 137 },
  { MerchantName: 'The Bengali Table', Title: 'Mishti Pulao Dinner Box', Zone: 'New Town', Cuisine: 'Bengali', Tags: ['Veg'], OriginalPrice: 410, StartPrice: 172, FloorPrice: 118, Quantity: 6, CO2Kg: 2.8, HygieneScore: 4.8, ExpiresInMinutes: 150 },
  { MerchantName: 'The Bengali Table', Title: 'Paneer Kathi Roll Duo', Zone: 'New Town', Cuisine: 'Bengali', Tags: ['Veg', 'High-Protein'], OriginalPrice: 370, StartPrice: 160, FloorPrice: 105, Quantity: 5, CO2Kg: 2.3, HygieneScore: 4.8, ExpiresInMinutes: 178 },
];

export function buildSeedDeal(
  deal: DealSeed,
  merchantId: string,
  now: number,
): Record<string, string | number> {
  const startsAt = new Date(now - 60_000).toISOString();
  const expiresAt = new Date(now + deal.ExpiresInMinutes * 60_000).toISOString();
  return {
    MerchantId: merchantId,
    MerchantName: deal.MerchantName,
    Title: deal.Title,
    Zone: deal.Zone,
    Cuisine: deal.Cuisine,
    Tags: JSON.stringify(deal.Tags),
    OriginalPrice: deal.OriginalPrice,
    StartPrice: deal.StartPrice,
    FloorPrice: deal.FloorPrice,
    Quantity: deal.Quantity,
    AvailableStock: deal.Quantity,
    StartsAt: startsAt,
    ExpiresAt: expiresAt,
    CO2Kg: deal.CO2Kg,
    HygieneScore: deal.HygieneScore,
    Status: 'ACTIVE',
  };
}

export function seededDealCandidate(
  id: string,
  deal: DealSeed,
  now: number,
): DealCandidate {
  return {
    id,
    title: deal.Title,
    merchant: deal.MerchantName,
    zone: deal.Zone,
    cuisine: deal.Cuisine,
    tags: deal.Tags,
    price: deal.StartPrice,
    expiresAt: new Date(now + deal.ExpiresInMinutes * 60_000).toISOString(),
  };
}
