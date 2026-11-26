export interface DealCandidate {
  id: string;
  title: string;
  merchant: string;
  zone: string;
  cuisine: string;
  tags: string[];
  price: number;
  expiresAt: string;
}

export function linearPrice(
  startPrice: number,
  floorPrice: number,
  startsAt: string,
  expiresAt: string,
  now: number,
): number {
  const start = Date.parse(startsAt);
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(start) || !Number.isFinite(expiry) || expiry <= start) {
    throw new Error('Deal has an invalid pricing window.');
  }

  const progress = Math.min(1, Math.max(0, (now - start) / (expiry - start)));
  return Math.round(Math.max(floorPrice, startPrice - (startPrice - floorPrice) * progress));
}

const stopWords = new Set([
  'a', 'an', 'and', 'for', 'i', 'in', 'me', 'my', 'of', 'or', 'please', 'the',
  'to', 'under', 'with', 'find', 'get', 'want', 'need', 'food', 'deal',
]);

export function matchDeals(prompt: string, deals: DealCandidate[]): DealCandidate[] {
  const query = prompt.toLowerCase();
  const budgetMatch = query.match(/\b(?:under|below|max(?:imum)?)\s*(?:₹|rs\.?\s*)?(\d{1,5})\b/i);
  const budget = budgetMatch ? Number(budgetMatch[1]) : undefined;
  const wantsVeg = /\b(vegetarian|veggie|veg|jain)\b/i.test(query);
  const wantsVegan = /\bvegan\b/i.test(query);
  const wantsProtein = /\bprotein|high[- ]?protein\b/i.test(query);
  const queryTerms = query
    .replace(/\b(?:under|below|max(?:imum)?)\s*(?:₹|rs\.?\s*)?\d{1,5}\b/gi, ' ')
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length > 2 && !stopWords.has(term));

  return deals
    .filter((deal) => {
      const tags = deal.tags.map((tag) => tag.toLowerCase());
      if (budget !== undefined && deal.price > budget) return false;
      if (wantsVeg && !tags.some((tag) => ['veg', 'vegetarian', 'jain'].includes(tag))) return false;
      if (wantsVegan && !tags.includes('vegan')) return false;
      if (wantsProtein && !tags.some((tag) => tag.includes('protein'))) return false;
      return true;
    })
    .map((deal) => {
      const searchable = `${deal.title} ${deal.merchant} ${deal.zone} ${deal.cuisine} ${deal.tags.join(' ')}`.toLowerCase();
      const score = queryTerms.reduce((total, term) => total + (searchable.includes(term) ? 1 : 0), 0);
      return { deal, score, expiry: Date.parse(deal.expiresAt) };
    })
    .sort((left, right) => right.score - left.score || left.expiry - right.expiry)
    .slice(0, 5)
    .map(({ deal }) => deal);
}
