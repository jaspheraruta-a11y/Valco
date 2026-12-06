import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Wifi, Wind, Users, Sparkles, UtensilsCrossed } from 'lucide-react';
import { useStore } from '../../providers/StoreProvider';
import { useCart } from '../../providers/CartProvider';
import { Button, SafeImage } from '../../components/ui/primitives';
import { ProductCustomizeModal } from '../menu/ProductCustomizeModal';
import { StarRatingDisplay } from '../../components/orders/OrderReviewModal';
import { formatReviewContext, formatReviewDate } from '../reviews/ReviewsPage';
import { apiRequest } from '../../lib/api';
import type { Product, PublicReviewsPayload } from '../../types/cafe';
import { formatPhp, formatTime12h } from '../../lib/utils';

const FEATURED_CATEGORIES = [
  { label: 'Rice Meals', slug: 'rice-meals', note: 'From ₱159' },
  { label: 'Pasta & Noodles', slug: 'pasta-and-noodles', note: 'Comfort bowls' },
  { label: 'Snacks & Salads', slug: 'snacks-and-salads', note: 'Crisp shareables' },
  { label: 'Coffee & Espresso', slug: 'coffee-and-espresso', note: 'Hot & Iced' },
  { label: 'Matcha & Lattes', slug: 'matcha-and-specialty', note: 'From ₱139' },
  { label: 'Smoothies & Sodas', slug: 'smoothies-and-refreshers', note: 'Chilled refreshers' },
  { label: 'Group Meals', slug: 'group-meals', note: '4–8+ Guests' },
];

export function HomePage() {
  const { data, loading, error, refresh } = useStore();
  const { quickAddProduct } = useCart();
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [reviewsData, setReviewsData] = useState<PublicReviewsPayload | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<PublicReviewsPayload>('/api/reviews?limit=6')
      .then((res) => {
        if (active) setReviewsData(res);
      })
      .catch(() => {
        // Keep homepage resilient if reviews fetch fails
      });
    return () => {
      active = false;
    };
  }, []);

  const liveStatus = data?.liveStatus;
  const bestSellers = (data?.products || [])
    .filter((p) => p.productType === 'menu' && p.isBestSeller)
    .slice(0, 6);
  const featuredReviews = (reviewsData?.reviews || []).slice(0, 3);

  return (
    <div className="pb-10">
      {/* HERO SECTION — Split editorial layout with full-bleed warm photography */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-14 lg:pt-12 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            {/* Live Manila Store Status (Clean typography — zero pulsing dots) */}
            <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[#5B7A43] mb-4">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                {loading
                  ? 'Checking Valencia City cafe hours…'
                  : liveStatus
                    ? `${liveStatus.headline} · ${liveStatus.manilaTimeDisplay} PHT`
                    : 'Open for Same-Day & Advance Orders'}
              </span>
            </div>

            <h1 className="font-serif text-fluid-hero font-semibold text-[#3D2817] tracking-tight">
              Good Food. Great Coffee. Better Moments.
            </h1>

            <p className="mt-4 sm:mt-5 text-sm sm:text-lg text-[#30251D]/80 leading-relaxed max-w-xl">
              Your cozy spot for comfort meals, refreshing drinks, and memorable moments. Whether
              it’s a quick coffee break or a meal with your favorite people, we’ve got something
              for you.
            </p>

            <div className="mt-7 sm:mt-8 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
              <Link to="/menu" className="w-full sm:w-auto">
                <Button size="lg" className="w-full sm:w-auto">
                  <span>Order Now</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
              <Link to="/menu" className="w-full sm:w-auto">
                <Button variant="outline" size="lg" className="w-full sm:w-auto">
                  Explore Our Menu
                </Button>
              </Link>
            </div>

            {liveStatus && (
              <p className="mt-5 text-xs sm:text-sm text-[#82776D]">
                {liveStatus.subtext}
              </p>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="aspect-[16/11] lg:aspect-auto lg:h-full min-h-[210px] sm:min-h-[300px] rounded-2xl overflow-hidden border border-[#E8DDD0] bg-[#EFE7DC]">
              <SafeImage
                src="/src/assets/images/hero_valco_cafe_1796299324697.jpg"
                alt="VALCO Cafe warm sunlit dining table with rice bowl, iced matcha, and freshly poured latte"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* 4 Revenue Streams Quick Strip below hero split */}
        <div className="mt-10 pt-8 border-t border-[#E8DDD0] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <Link to="/menu" className="group block">
            <p className="text-xs font-medium text-[#C98A3E]">01 · Everyday Cafe</p>
            <p className="font-serif text-lg font-semibold text-[#3D2817] mt-1 group-hover:underline">
              Rice Meals & Drinks
            </p>
            <p className="text-sm text-[#82776D] mt-1">
              Same-day pickup, delivery, or pre-order from ₱139.
            </p>
          </Link>
          <Link to="/group-meals" className="group block">
            <p className="text-xs font-medium text-[#C98A3E]">02 · Group Dining</p>
            <p className="font-serif text-lg font-semibold text-[#3D2817] mt-1 group-hover:underline">
              Long Table Reservations
            </p>
            <p className="text-sm text-[#82776D] mt-1">
              Pre-order shared bundles for 4 to 8+ guests.
            </p>
          </Link>
          <Link to="/party-platters" className="group block">
            <p className="text-xs font-medium text-[#C98A3E]">03 · Celebrations</p>
            <p className="font-serif text-lg font-semibold text-[#3D2817] mt-1 group-hover:underline">
              Advance Party Platters
            </p>
            <p className="text-sm text-[#82776D] mt-1">
              8–10 pax celebration trays from ₱450–₱900.
            </p>
          </Link>
          <Link to="/drink-station" className="group block">
            <p className="text-xs font-medium text-[#C98A3E]">04 · Mobile Bar</p>
            <p className="font-serif text-lg font-semibold text-[#3D2817] mt-1 group-hover:underline">
              VALCO Drink Station
            </p>
            <p className="text-sm text-[#82776D] mt-1">
              Event coffee & beverage catering starting at ₱5,000.
            </p>
          </Link>
        </div>
      </section>

      {/* FEATURED CATEGORIES */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 border-t border-[#E8DDD0]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div>
            <p className="text-xs font-medium text-[#C98A3E]">Curated Menu</p>
            <h2 className="font-serif text-fluid-section font-semibold text-[#3D2817] mt-1">
              Explore by Category
            </h2>
          </div>
          <Link
            to="/menu"
            className="text-sm font-medium text-[#3D2817] hover:text-[#C98A3E] inline-flex items-center gap-1.5"
          >
            View full menu <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 sm:gap-3">
          {FEATURED_CATEGORIES.map((cat) => (
            <Link
              key={cat.slug}
              to={cat.slug === 'group-meals' ? '/group-meals' : `/menu?category=${cat.slug}`}
              className="bg-white border border-[#E8DDD0] rounded-xl p-3.5 sm:p-4 hover:border-[#3D2817] transition-all duration-150 hover:-translate-y-0.5 flex flex-col justify-between min-h-[88px] sm:min-h-[104px]"
            >
              <span className="font-serif text-sm sm:text-base font-semibold text-[#3D2817] leading-snug">
                {cat.label}
              </span>
              <span className="text-xs text-[#82776D] mt-2.5 sm:mt-3">{cat.note}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* BEST SELLERS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14 border-t border-[#E8DDD0]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div>
            <p className="text-xs font-medium text-[#C98A3E]">House Favorites</p>
            <h2 className="font-serif text-fluid-section font-semibold text-[#3D2817] mt-1">
              Best Sellers
            </h2>
          </div>
          <Link
            to="/menu?filter=best-sellers"
            className="text-sm font-medium text-[#3D2817] hover:text-[#C98A3E] inline-flex items-center gap-1.5"
          >
            See all best sellers <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {error ? (
          <div className="bg-white border border-[#E8DDD0] rounded-xl p-8 text-center">
            <p className="text-sm text-[#A63A2B] mb-4">{error}</p>
            <Button variant="outline" onClick={() => void refresh()}>
              Retry Loading Menu
            </Button>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white border border-[#E8DDD0] rounded-xl overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#EFE7DC]" />
                <div className="p-5 space-y-3">
                  <div className="h-5 bg-[#EFE7DC] rounded w-2/3" />
                  <div className="h-4 bg-[#EFE7DC] rounded w-full" />
                  <div className="h-10 bg-[#EFE7DC] rounded w-1/3 mt-4" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {bestSellers.map((product) => (
              <article
                key={product.id}
                className="bg-white border border-[#E8DDD0] rounded-xl overflow-hidden flex flex-col transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="aspect-[4/3] bg-[#EFE7DC] overflow-hidden">
                  <SafeImage
                    src={product.imageUrl}
                    alt={product.name}
                    fallbackTitle={product.name}
                    className="w-full h-full"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-xs text-[#82776D] flex items-center gap-1.5 flex-wrap">
                    <span>{product.categoryName}</span>
                    {product.isVegetarian && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#5B7A43] font-medium">Vegetarian</span>
                      </>
                    )}
                    {!product.isAvailable && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#A63A2B] font-medium">Sold Out</span>
                      </>
                    )}
                  </div>
                  <h3 className="font-serif text-lg font-semibold text-[#3D2817] mt-1">
                    {product.name}
                  </h3>
                  <p className="text-sm text-[#82776D] mt-1.5 line-clamp-2 flex-1">
                    {product.description}
                  </p>
                  <div className="mt-5 pt-4 border-t border-[#E8DDD0] flex flex-wrap items-center justify-between gap-2.5">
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
                          ? 'Customize & Add'
                          : 'Add to Cart'
                        : 'Sold Out'}
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* PROMOTIONAL SECTION — Skip the Waiting */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
        <div className="bg-[#3D2817] text-[#FAF6F0] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#C98A3E]">Order Ahead · Group Dining</p>
            <h2 className="font-serif text-fluid-page font-semibold text-white mt-2">
              Skip the Waiting — Order Ahead Today!
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#E8DDD0]/90 leading-relaxed max-w-xl">
              Planning lunch with classmates, teammates, or family? Schedule your pickup or reserve
              our Long Table with a pre-ordered group meal so warm rice bowls, pasta, and iced
              drinks meet you the moment you arrive.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row sm:flex-wrap gap-3">
              <Link to="/group-meals" className="w-full sm:w-auto">
                <Button variant="secondary" size="lg" className="w-full sm:w-auto">
                  Explore Group Meals
                </Button>
              </Link>
              <Link to="/party-platters" className="w-full sm:w-auto">
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto bg-transparent text-white border-[#E8DDD0]/40 hover:bg-white/10 hover:text-white hover:border-white"
                >
                  Order Party Platters
                </Button>
              </Link>
            </div>
          </div>
          <div className="lg:col-span-5 min-h-[210px] sm:min-h-[240px]">
            <SafeImage
              src="/src/assets/images/platter_feast_spread_1796299327188.jpg"
              alt="VALCO Cafe sharing feast and party platters spread on wooden table"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* CUSTOMER REVIEWS — Real Verified Feedback */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14 border-t border-[#E8DDD0]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div>
            <p className="text-xs font-medium text-[#C98A3E]">Guest Reviews</p>
            <h2 className="font-serif text-fluid-section font-semibold text-[#3D2817] mt-1">
              Loved by Our Customers
            </h2>
            {reviewsData && reviewsData.totalReviews > 0 && (
              <div className="flex items-center gap-2.5 mt-2 text-xs text-[#82776D]">
                <StarRatingDisplay rating={Math.round(reviewsData.averageRating)} size="xs" />
                <span className="font-mono font-semibold text-[#3D2817] tabular-nums">
                  {reviewsData.averageRating.toFixed(1)} / 5
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {reviewsData.totalReviews} verified{' '}
                  {reviewsData.totalReviews === 1 ? 'review' : 'reviews'}
                </span>
              </div>
            )}
          </div>
          <Link
            to="/reviews"
            className="text-sm font-medium text-[#3D2817] hover:text-[#C98A3E] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            View all reviews <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {featuredReviews.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {featuredReviews.map((rv) => (
              <article
                key={rv.id}
                className="bg-white border border-[#E8DDD0] rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <StarRatingDisplay rating={rv.rating} size="sm" />
                    <span className="font-mono text-xs font-semibold text-[#3D2817] tabular-nums">
                      {rv.rating}.0 / 5
                    </span>
                  </div>
                  {rv.comment ? (
                    <p className="text-sm text-[#30251D] leading-relaxed line-clamp-4">
                      “{rv.comment}”
                    </p>
                  ) : (
                    <p className="text-sm text-[#82776D] italic">
                      Rated {rv.rating} out of 5 stars.
                    </p>
                  )}
                </div>
                <div className="pt-4 border-t border-[#E8DDD0] text-xs text-[#82776D] space-y-0.5">
                  <p className="font-semibold text-[#3D2817] text-sm">{rv.reviewerName}</p>
                  <p>
                    {formatReviewContext(rv)} · {formatReviewDate(rv.createdAt)}
                  </p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="bg-white border border-[#E8DDD0] rounded-xl p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-serif text-lg font-semibold text-[#3D2817]">
                Be the first to review VALCO Cafe
              </h3>
              <p className="text-sm text-[#82776D] mt-1">
                Reviews from completed orders appear here automatically so new guests know what
                others love.
              </p>
            </div>
            <Link to="/reviews" className="shrink-0">
              <Button variant="outline" size="sm">
                Open Reviews Tab
              </Button>
            </Link>
          </div>
        )}
      </section>

      {/* CAFE EXPERIENCE & ABOUT SECTION */}
      <section
        id="about"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 border-t border-[#E8DDD0]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-[#C98A3E]">The VALCO Experience</p>
            <h2 className="font-serif text-fluid-section font-semibold text-[#3D2817] mt-1">
              A Warm Space Built for Staying Awhile
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#30251D]/80 leading-relaxed">
              Designed for students, remote workers, families, and barkadas in Valencia City —
              bring your laptop for focused mornings or gather around our Long Table for unhurried
              dinners.
            </p>

            <div className="mt-7 sm:mt-8 grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <Wifi className="w-5 h-5 text-[#C98A3E] mb-2" />
                <h3 className="font-sans text-sm font-semibold text-[#3D2817]">Strong Wi-Fi</h3>
                <p className="text-xs text-[#82776D] mt-1">
                  Reliable connection for study sessions and remote work.
                </p>
              </div>
              <div>
                <Wind className="w-5 h-5 text-[#C98A3E] mb-2" />
                <h3 className="font-sans text-sm font-semibold text-[#3D2817]">
                  Air-Conditioned Comfort
                </h3>
                <p className="text-xs text-[#82776D] mt-1">
                  Cool, welcoming interior from morning coffee through evening meals.
                </p>
              </div>
              <div>
                <Users className="w-5 h-5 text-[#C98A3E] mb-2" />
                <h3 className="font-sans text-sm font-semibold text-[#3D2817]">
                  Long Table Seating
                </h3>
                <p className="text-xs text-[#82776D] mt-1">
                  Spacious seating ready for groups of 6 or more on request.
                </p>
              </div>
              <div>
                <UtensilsCrossed className="w-5 h-5 text-[#C98A3E] mb-2" />
                <h3 className="font-sans text-sm font-semibold text-[#3D2817]">
                  Freshly Cooked Comfort
                </h3>
                <p className="text-xs text-[#82776D] mt-1">
                  Made-to-order rice bowls, pasta, smoothies, and vegetarian picks.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E8DDD0]">
              <div>
                <h3 className="font-serif text-xl font-semibold text-[#3D2817]">
                  Weekly Cafe Hours
                </h3>
                <p className="text-xs text-[#82776D]">
                  Calculated automatically in Philippine Time (Asia/Manila)
                </p>
              </div>
              <Link to="/drink-station" className="text-xs font-medium text-[#C98A3E] hover:underline flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Hosting an event? Explore VALCO Drink Station</span>
              </Link>
            </div>

            <div className="divide-y divide-[#E8DDD0]/70 mt-2">
              {(data?.hours || []).map((h) => (
                <div
                  key={h.dayOfWeek}
                  className="py-3 grid grid-cols-1 sm:grid-cols-[7.5rem_1fr_auto] items-baseline gap-0.5 sm:gap-3 text-sm"
                >
                  <span className="font-medium text-[#3D2817]">{h.dayName}</span>
                  <span className="font-mono text-xs sm:text-sm text-[#30251D] tabular-nums">
                    {h.isOpen
                      ? `${formatTime12h(h.openTime)} – ${formatTime12h(h.closeTime)}`
                      : 'Closed'}
                  </span>
                  {h.isOpen && (
                    <span className="text-xs text-[#82776D]">
                      Last delivery {formatTime12h(h.deliveryLastOrder)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <ProductCustomizeModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
      />
    </div>
  );
}
