import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, Trash2, X, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { useCart } from '../../providers/CartProvider';
import { useStore } from '../../providers/StoreProvider';
import { Button, SafeImage } from '../../components/ui/primitives';
import { formatPhp } from '../../lib/utils';

export function CartDrawer() {
  const navigate = useNavigate();
  const { data } = useStore();
  const {
    items,
    drawerOpen,
    setDrawerOpen,
    updateQuantity,
    removeItem,
    quickAddProduct,
    subtotal,
    hasMealWithoutDrink,
  } = useCart();

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [drawerOpen, setDrawerOpen]);

  if (!drawerOpen) return null;

  const upsellDrinks = (data?.products || [])
    .filter((p) => p.isComboUpsell && p.isAvailable)
    .slice(0, 3);

  const handleCheckout = () => {
    setDrawerOpen(false);
    navigate('/checkout');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#30251D]/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Cart"
      onClick={(e) => {
        if (e.target === e.currentTarget) setDrawerOpen(false);
      }}
    >
      <div className="w-full max-w-md bg-[#FAF6F0] h-[100dvh] flex flex-col border-l border-[#E8DDD0] shadow-2xl pt-safe">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-white border-b border-[#E8DDD0] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-serif text-xl font-semibold text-[#3D2817]">Your Order</h2>
            <p className="text-xs text-[#82776D]">
              {items.length === 0
                ? 'No items added yet'
                : `${items.reduce((a, b) => a + b.quantity, 0)} items ready for checkout`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close cart"
            className="inline-flex items-center justify-center w-10 h-10 -mr-1.5 rounded-lg text-[#82776D] hover:text-[#3D2817] hover:bg-[#FAF6F0] touch-manipulation shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {items.length === 0 ? (
            <div className="text-center py-16 px-4">
              <ShoppingBag className="w-10 h-10 text-[#C98A3E] mx-auto mb-3" strokeWidth={1.5} />
              <h3 className="font-serif text-lg font-semibold text-[#3D2817]">
                Your tray is empty
              </h3>
              <p className="text-sm text-[#82776D] mt-1.5 mb-6">
                Explore our rice meals, creamy pastas, specialty espresso, and ceremonial matcha.
              </p>
              <Button
                onClick={() => {
                  setDrawerOpen(false);
                  navigate('/menu');
                }}
              >
                Browse Menu
              </Button>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {items.map((item) => (
                  <div
                    key={item.cartKey}
                    className="bg-white border border-[#E8DDD0] rounded-xl p-3 sm:p-3.5 flex gap-3"
                  >
                    <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#EFE7DC] shrink-0">
                      <SafeImage
                        src={item.imageUrl}
                        alt={item.productName}
                        className="w-full h-full"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-medium text-sm text-[#3D2817] leading-snug break-words">
                          {item.productName}
                        </h4>
                        <button
                          type="button"
                          onClick={() => removeItem(item.cartKey)}
                          aria-label={`Remove ${item.productName}`}
                          className="inline-flex items-center justify-center w-8 h-8 -mr-1.5 -mt-1 text-[#82776D] hover:text-[#A63A2B] rounded-md touch-manipulation shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      {item.selectedModifiers.length > 0 && (
                        <p className="text-xs text-[#82776D] mt-0.5 leading-relaxed break-words">
                          {item.selectedModifiers.map((m) => m.optionName).join(' · ')}
                        </p>
                      )}
                      <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                        <div className="inline-flex items-center border border-[#E8DDD0] rounded-lg bg-[#FAF6F0]">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.cartKey, item.quantity - 1)}
                            aria-label="Decrease quantity"
                            className="w-9 h-9 flex items-center justify-center text-[#3D2817] touch-manipulation"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-7 text-center font-mono text-xs tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.cartKey, item.quantity + 1)}
                            aria-label="Increase quantity"
                            className="w-9 h-9 flex items-center justify-center text-[#3D2817] touch-manipulation"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="font-mono text-sm font-semibold text-[#3D2817] tabular-nums">
                          {formatPhp(item.unitPrice * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Smart Upselling — Make it a Comfort Combo! */}
              {hasMealWithoutDrink && upsellDrinks.length > 0 && (
                <div className="pt-4 border-t border-[#E8DDD0]">
                  <p className="font-serif text-base font-semibold text-[#3D2817]">
                    Make it a Comfort Combo!
                  </p>
                  <p className="text-xs text-[#82776D] mt-0.5 mb-3">
                    Pair your meal with a freshly crafted drink in one tap.
                  </p>
                  <div className="space-y-2">
                    {upsellDrinks.map((drink) => (
                      <div
                        key={drink.id}
                        className="flex items-center justify-between gap-3 bg-white border border-[#E8DDD0] rounded-lg p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#3D2817] truncate">
                            {drink.name}
                          </p>
                          <p className="font-mono text-xs text-[#82776D] tabular-nums">
                            {formatPhp(drink.price)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            quickAddProduct(drink);
                            toast.success(`Added ${drink.name} to your combo!`);
                          }}
                          className="h-9 px-3.5 rounded-md bg-[#5B7A43] text-white text-xs font-medium hover:bg-[#4B6637] whitespace-nowrap shrink-0 touch-manipulation"
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Totals */}
        {items.length > 0 && (
          <div className="p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-white border-t border-[#E8DDD0] space-y-3 shrink-0">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#82776D]">Subtotal</span>
              <span className="font-mono text-base font-semibold text-[#3D2817] tabular-nums">
                {formatPhp(subtotal)}
              </span>
            </div>
            <p className="text-xs text-[#82776D]">
              Delivery fees (if selected) and final totals are confirmed at checkout.
            </p>
            <Button onClick={handleCheckout} size="lg" className="w-full">
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
