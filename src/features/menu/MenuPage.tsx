import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useStore } from '../../providers/StoreProvider';
import { useCart } from '../../providers/CartProvider';
import { Button, Input, SafeImage } from '../../components/ui/primitives';
import { ProductCustomizeModal } from './ProductCustomizeModal';
import type { Product } from '../../types/cafe';
import { formatPhp } from '../../lib/utils';

const PRIMARY_CATEGORIES = [
  { id: 'all', label: 'All Menu' },
  { id: 'rice-meals', label: 'Rice Meals' },
  { id: 'pasta-and-noodles', label: 'Pasta & Noodles' },
  { id: 'snacks-and-salads', label: 'Snacks & Salads' },
  { id: 'coffee-and-espresso', label: 'Coffee & Espresso' },
  { id: 'matcha-and-specialty', label: 'Matcha & Lattes' },
  { id: 'smoothies-and-refreshers', label: 'Smoothies & Sodas' },
  { id: 'group-meals', label: 'Group Meals' },
];

const QUICK_HIGHLIGHTS = [
  { id: 'best-sellers', label: 'Best Sellers' },
  { id: 'drinks', label: 'All Drinks' },
  { id: 'vegetarian', label: 'Vegetarian' },
];

const ALL_FILTER_OPTIONS = [...PRIMARY_CATEGORIES, ...QUICK_HIGHLIGHTS];

const FILTER_SLUG_ALIASES: Record<string, string> = {
  'pasta-ramyun': 'pasta-and-noodles',
  'snacks-salads': 'snacks-and-salads',
  'coffee-espresso': 'coffee-and-espresso',
  'matcha-smoothies': 'matcha-and-specialty',
  'fruit-sodas': 'smoothies-and-refreshers',
  'vegetarian-picks': 'vegetarian',
};

const DRINK_SLUGS = new Set([
  'coffee-and-espresso',
  'matcha-and-specialty',
  'smoothies-and-refreshers',
]);

const CATEGORY_ALIASES: Record<string, string[]> = {
  'rice-meals': ['rice', 'meals', 'rice meals'],
  'pasta-and-noodles': ['pasta', 'noodles', 'ramyun', 'pasta and noodles'],
  'snacks-and-salads': ['snacks', 'burgers', 'salads', 'snacks and salads', 'snacks burgers salads'],
  'coffee-and-espresso': ['coffee', 'espresso', 'drinks', 'beverages', 'coffee and espresso'],
  'matcha-and-specialty': ['matcha', 'specialty', 'lattes', 'drinks', 'beverages', 'matcha and specialty'],
  'smoothies-and-refreshers': [
    'smoothies',
    'fruit',
    'sodas',
    'refreshers',
    'drinks',
    'beverages',
    'smoothies and fruit sodas',
  ],
  'group-meals': ['group', 'meals', 'group meals', 'barkada', 'family'],
};

const STOP_WORDS = new Set(['and', 'the', 'of', 'with', 'in', 'for']);

function normalizeFilterId(raw: string | null): string {
  if (!raw) return 'all';
  const cleaned = raw.trim().toLowerCase();
  return FILTER_SLUG_ALIASES[cleaned] || cleaned;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularize(word: string): string {
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) {
    return word.slice(0, -1);
  }
  return word;
}

function tokenMatchesWord(queryToken: string, candidateWord: string): boolean {
  const q = singularize(queryToken);
  const c = singularize(candidateWord);
  if (!q || !c) return false;
  if (c === q) return true;
  if (q.length >= 2 && c.startsWith(q)) return true;
  if (
    q.length >= 4 &&
    c.length >= 4 &&
    q.slice(0, -1) === c.slice(0, -1) &&
    (q.endsWith('y') || c.endsWith('y'))
  ) {
    return true;
  }
  return false;
}

interface ScoredProduct {
  product: Product;
  categoryScore: number;
  itemScore: number;
  totalScore: number;
  index: number;
}

function scoreProductsForQuery(products: Product[], rawQuery: string): ScoredProduct[] {
  const normQuery = normalizeText(rawQuery);
  if (!normQuery) {
    return products.map((product, index) => ({
      product,
      categoryScore: 0,
      itemScore: 0,
      totalScore: 0,
      index,
    }));
  }

  const rawTokens = normQuery.split(' ').filter(Boolean);
  const meaningfulTokens = rawTokens.filter((t) => !STOP_WORDS.has(t));
  const tokens = meaningfulTokens.length > 0 ? meaningfulTokens : rawTokens;

  const scored: ScoredProduct[] = [];

  products.forEach((product, index) => {
    const catNorm = normalizeText(product.categoryName || '');
    const catSlugNorm = normalizeText((product.categorySlug || '').replace(/-/g, ' '));
    const aliases = CATEGORY_ALIASES[product.categorySlug] || [];
    const catWords = Array.from(
      new Set(
        [
          ...catNorm.split(' '),
          ...catSlugNorm.split(' '),
          ...aliases.flatMap((a) => normalizeText(a).split(' ')),
        ].filter(Boolean),
      ),
    );

    const nameNorm = normalizeText(product.name || '');
    const nameWords = nameNorm.split(' ').filter(Boolean);
    const descNorm = normalizeText(product.description || '');
    const descWords = descNorm.split(' ').filter(Boolean);

    const allTokensMatchCategory = tokens.every((t) =>
      catWords.some((w) => tokenMatchesWord(t, w)),
    );
    const exactCategoryMatch =
      catNorm === normQuery ||
      catNorm.includes(normQuery) ||
      aliases.some((a) => normalizeText(a) === normQuery);

    let categoryScore = 0;
    if (exactCategoryMatch) {
      categoryScore = 1200;
    } else if (allTokensMatchCategory) {
      categoryScore = 1000;
    }

    const allTokensMatchName = tokens.every((t) =>
      nameWords.some((w) => tokenMatchesWord(t, w)),
    );
    let nameScore = 0;
    if (nameNorm === normQuery) {
      nameScore = 900;
    } else if (nameNorm.startsWith(normQuery)) {
      nameScore = 800;
    } else if (nameNorm.includes(normQuery)) {
      nameScore = 700;
    } else if (allTokensMatchName) {
      nameScore = 600;
    }

    let combinedScore = 0;
    if (categoryScore === 0 && nameScore === 0) {
      const allTokensMatchNameOrCat = tokens.every(
        (t) =>
          nameWords.some((w) => tokenMatchesWord(t, w)) ||
          catWords.some((w) => tokenMatchesWord(t, w)),
      );
      if (allTokensMatchNameOrCat) {
        combinedScore = 450;
      }
    }

    let descScore = 0;
    if (categoryScore === 0 && nameScore === 0 && combinedScore === 0) {
      const allTokensMatchAny = tokens.every(
        (t) =>
          nameWords.some((w) => tokenMatchesWord(t, w)) ||
          catWords.some((w) => tokenMatchesWord(t, w)) ||
          descWords.some((w) => tokenMatchesWord(t, w)),
      );
      if (allTokensMatchAny) {
        descScore = descNorm.includes(normQuery) ? 80 : 50;
      }
    }

    const totalScore = categoryScore + nameScore + combinedScore + descScore;
    if (totalScore > 0) {
      scored.push({
        product,
        categoryScore,
        itemScore: nameScore + combinedScore + descScore,
        totalScore,
        index,
      });
    }
  });

  // When strong category or product-name matches exist, suppress incidental description-only
  // mentions from unrelated categories (e.g. "served with side salad" in Rice Meals when searching "salad").
  const hasStrongMatch = scored.some((s) => s.totalScore >= 450);
  if (hasStrongMatch) {
    return scored.filter((s) => s.totalScore >= 450);
  }

  return scored;
}

function matchesQuickFilter(product: Product, filterId: string): boolean {
  if (filterId === 'all') return true;
  if (filterId === 'best-sellers') return product.isBestSeller;
  if (filterId === 'vegetarian') return product.isVegetarian;
  if (filterId === 'drinks') return DRINK_SLUGS.has(product.categorySlug);
  return product.categorySlug === filterId;
}

export function MenuPage() {
  const { data, loading, error, refresh } = useStore();
  const { quickAddProduct } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramFilter = normalizeFilterId(
    searchParams.get('filter') || searchParams.get('category'),
  );

  const [activeFilter, setActiveFilter] = useState(paramFilter);
  const [query, setQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  useEffect(() => {
    setActiveFilter(paramFilter);
  }, [paramFilter]);

  const menuProducts = useMemo(
    () => (data?.products || []).filter((p) => p.productType !== 'party_platter'),
    [data],
  );

  const categoryOrderMap = useMemo(() => {
    const order = new Map<string, number>();
    (data?.categories || []).forEach((cat, idx) => {
      order.set(cat.slug, idx);
    });
    return order;
  }, [data?.categories]);

  const { groupedByCategory, expandedToAllCategories } = useMemo(() => {
    const trimmed = query.trim();
    const inActiveFilter = menuProducts.filter((p) => matchesQuickFilter(p, activeFilter));

    let scored = scoreProductsForQuery(inActiveFilter, trimmed);
    let expanded = false;

    // If the user typed a search query while on a narrow category filter and nothing matched there,
    // search across the full menu automatically so their search still finds the right category.
    if (trimmed && activeFilter !== 'all' && scored.length === 0) {
      scored = scoreProductsForQuery(menuProducts, trimmed);
      expanded = scored.length > 0;
    }

    const map = new Map<
      string,
      {
        slug: string;
        title: string;
        categoryScore: number;
        bestItemScore: number;
        canonicalOrder: number;
        entries: ScoredProduct[];
      }
    >();

    for (const entry of scored) {
      const key = entry.product.categorySlug || 'other';
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          slug: key,
          title: entry.product.categoryName || 'Menu',
          categoryScore: entry.categoryScore,
          bestItemScore: entry.itemScore,
          canonicalOrder: categoryOrderMap.get(key) ?? 999,
          entries: [entry],
        });
      } else {
        existing.entries.push(entry);
        if (entry.categoryScore > existing.categoryScore) {
          existing.categoryScore = entry.categoryScore;
        }
        if (entry.itemScore > existing.bestItemScore) {
          existing.bestItemScore = entry.itemScore;
        }
      }
    }

    const groups = Array.from(map.values())
      .map((group) => {
        const sortedEntries = [...group.entries].sort((a, b) => {
          if (trimmed && b.totalScore !== a.totalScore) {
            return b.totalScore - a.totalScore;
          }
          if (b.product.isBestSeller !== a.product.isBestSeller) {
            return Number(b.product.isBestSeller) - Number(a.product.isBestSeller);
          }
          return a.index - b.index;
        });

        return {
          slug: group.slug,
          title: group.title,
          categoryScore: group.categoryScore,
          bestItemScore: group.bestItemScore,
          canonicalOrder: group.canonicalOrder,
          items: sortedEntries.map((e) => e.product),
        };
      })
      .sort((a, b) => {
        if (trimmed) {
          if (b.categoryScore !== a.categoryScore) {
            return b.categoryScore - a.categoryScore;
          }
          if (b.bestItemScore !== a.bestItemScore) {
            return b.bestItemScore - a.bestItemScore;
          }
        }
        return a.canonicalOrder - b.canonicalOrder;
      });

    return { groupedByCategory: groups, expandedToAllCategories: expanded };
  }, [menuProducts, activeFilter, query, categoryOrderMap]);

  const filterCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const opt of ALL_FILTER_OPTIONS) {
      counts[opt.id] = menuProducts.filter((p) => matchesQuickFilter(p, opt.id)).length;
    }
    return counts;
  }, [menuProducts]);

  const totalVisibleItems = useMemo(
    () => groupedByCategory.reduce((sum, g) => sum + g.items.length, 0),
    [groupedByCategory],
  );

  const activeFilterLabel =
    ALL_FILTER_OPTIONS.find((f) => f.id === activeFilter)?.label || activeFilter;

  const handleSelectFilter = (id: string) => {
    setActiveFilter(id);
    if (id === 'all') {
      setSearchParams({});
    } else {
      setSearchParams({ filter: id });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E8DDD0]">
        <div>
          <p className="text-xs font-medium text-[#C98A3E]">VALCO Kitchen & Espresso Bar</p>
          <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817] mt-1">
            Our Cafe Menu
          </h1>
          <p className="text-sm text-[#82776D] mt-1">
            Select a category below or search for any dish or drink.
          </p>
        </div>
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-[#82776D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search katsu, coffee, salads, pasta…"
            aria-label="Search menu items"
            className="pl-10 pr-9"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#82776D] hover:text-[#3D2817] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Zero-Scroll Category Grid */}
      <nav aria-label="Menu categories" className="pt-5 pb-3 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
          {PRIMARY_CATEGORIES.map((cat) => {
            const active = activeFilter === cat.id;
            const count = filterCounts[cat.id] ?? 0;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectFilter(cat.id)}
                className={`group min-h-[48px] px-3 py-2.5 rounded-xl border text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C98A3E] flex flex-col justify-between ${
                  active
                    ? 'bg-[#3D2817] border-[#3D2817] text-[#FAF6F0] shadow-sm'
                    : 'bg-white border-[#E8DDD0] text-[#3D2817] hover:border-[#C98A3E] hover:bg-[#FAF6F0]'
                }`}
              >
                <span className="text-xs font-semibold leading-tight whitespace-nowrap truncate block w-full">
                  {cat.label}
                </span>
                <span
                  className={`text-[11px] font-mono tabular-nums mt-1 block ${
                    active ? 'text-[#E8C089]' : 'text-[#82776D] group-hover:text-[#3D2817]'
                  }`}
                >
                  {count} {count === 1 ? 'item' : 'items'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Quick Highlights & Live Count Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#82776D] mr-0.5">Quick filters:</span>
            {QUICK_HIGHLIGHTS.map((hl) => {
              const active = activeFilter === hl.id;
              const count = filterCounts[hl.id] ?? 0;
              return (
                <button
                  key={hl.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectFilter(active ? 'all' : hl.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C98A3E] inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#C98A3E] border-[#C98A3E] text-[#FAF6F0]'
                      : 'bg-[#FAF6F0] border-[#E8DDD0] text-[#3D2817] hover:border-[#3D2817]'
                  }`}
                >
                  <span>{hl.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? 'text-[#FAF6F0]/90' : 'text-[#82776D]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          {!loading && !error && (
            <p className="text-xs text-[#82776D] font-mono tabular-nums">
              Showing {totalVisibleItems} {totalVisibleItems === 1 ? 'dish' : 'dishes'}
            </p>
          )}
        </div>
      </nav>

      {expandedToAllCategories && query.trim() && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#82776D] bg-[#FAF6F0] border border-[#E8DDD0] rounded-lg px-3.5 py-2">
          <span>
            No matches for &ldquo;{query.trim()}&rdquo; inside <strong>{activeFilterLabel}</strong> —
            showing matching results across the full menu.
          </span>
          <button
            type="button"
            onClick={() => handleSelectFilter('all')}
            className="font-medium text-[#3D2817] underline underline-offset-2 hover:text-[#C98A3E]"
          >
            Switch filter to All
          </button>
        </div>
      )}

      {/* Menu Listing */}
      {error ? (
        <div className="bg-white border border-[#E8DDD0] rounded-xl p-10 text-center mt-6">
          <p className="text-sm text-[#A63A2B] mb-4">{error}</p>
          <Button variant="outline" onClick={() => void refresh()}>
            Try Again
          </Button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="bg-white border border-[#E8DDD0] rounded-xl overflow-hidden animate-pulse"
            >
              <div className="aspect-[4/3] bg-[#EFE7DC]" />
              <div className="p-5 space-y-3">
                <div className="h-5 bg-[#EFE7DC] rounded w-2/3" />
                <div className="h-4 bg-[#EFE7DC] rounded w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : groupedByCategory.length === 0 ? (
        <div className="bg-white border border-[#E8DDD0] rounded-xl p-12 text-center mt-6">
          <SlidersHorizontal className="w-8 h-8 text-[#C98A3E] mx-auto mb-3" />
          <h2 className="font-serif text-xl font-semibold text-[#3D2817]">No matching dishes</h2>
          <p className="text-sm text-[#82776D] mt-1 mb-5">
            Try clearing your search or choosing another category filter.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setQuery('');
              handleSelectFilter('all');
            }}
          >
            Reset Filters
          </Button>
        </div>
      ) : (
        <div className="space-y-12 mt-6">
          {groupedByCategory.map((group) => (
            <section key={group.slug}>
              <div className="flex items-baseline justify-between mb-5">
                <h2 className="font-serif text-2xl font-semibold text-[#3D2817]">
                  {group.title}
                </h2>
                <span className="text-xs text-[#82776D] font-mono tabular-nums">
                  {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {group.items.map((product) => (
                  <article
                    key={product.id}
                    className={`bg-white border border-[#E8DDD0] rounded-xl overflow-hidden flex flex-col transition-all duration-150 ${
                      product.isAvailable
                        ? 'hover:-translate-y-0.5 hover:shadow-md'
                        : 'opacity-70'
                    }`}
                  >
                    <div className="aspect-[4/3] bg-[#EFE7DC] overflow-hidden">
                      <SafeImage
                        src={product.imageUrl}
                        alt={product.name}
                        fallbackTitle={product.name}
                        className="w-full h-full"
                      />
                    </div>
                    <div className="p-4 sm:p-5 flex-1 flex flex-col">
                      <div className="text-xs text-[#82776D] flex items-center gap-1.5 flex-wrap">
                        <span>{product.categoryName}</span>
                        {product.isBestSeller && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#C98A3E] font-medium">Best Seller</span>
                          </>
                        )}
                        {product.isVegetarian && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#5B7A43] font-medium">Vegetarian</span>
                          </>
                        )}
                        {!product.isAvailable && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#A63A2B] font-semibold">Sold Out</span>
                          </>
                        )}
                      </div>

                      <h3 className="font-serif text-lg font-semibold text-[#3D2817] mt-1">
                        {product.name}
                      </h3>
                      <p className="text-sm text-[#82776D] mt-1.5 line-clamp-2 flex-1">
                        {product.description}
                      </p>

                      {product.modifiers.length > 0 && (
                        <p className="text-xs text-[#82776D] mt-3">
                          Customizable:{' '}
                          {product.modifiers.map((m) => m.name).join(', ')}
                        </p>
                      )}

                      <div className="mt-4 pt-4 border-t border-[#E8DDD0] flex flex-wrap items-center justify-between gap-2.5">
                        <span className="font-mono text-base font-semibold text-[#3D2817] tabular-nums">
                          {formatPhp(product.price)}
                        </span>
                        <Button
                          size="sm"
                          disabled={!product.isAvailable}
                          onClick={(e) => {
                            if (product.modifiers.length > 0) {
                              setSelectedProduct(product);
                            } else {
                              quickAddProduct(product, e.currentTarget);
                            }
                          }}
                        >
                          {product.isAvailable
                            ? product.modifiers.length > 0
                              ? 'Customize'
                              : 'Add to Cart'
                            : 'Sold Out'}
                        </Button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <ProductCustomizeModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
      />
    </div>
  );
}
