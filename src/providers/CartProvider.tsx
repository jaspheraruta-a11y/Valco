import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Coffee } from 'lucide-react';
import type { CartItem, Product, SelectedCartModifier } from '../types/cafe';

export interface FlyOriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface FlyingCartToken {
  id: number;
  imageUrl?: string | null;
  label: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
}

interface CartContextValue {
  items: CartItem[];
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  addItem: (
    product: Product,
    selectedModifiers: SelectedCartModifier[],
    quantity?: number,
    originEl?: HTMLElement | null,
  ) => void;
  quickAddProduct: (product: Product, originEl?: HTMLElement | null) => void;
  updateQuantity: (cartKey: string, quantity: number) => void;
  removeItem: (cartKey: string) => void;
  clearCart: () => void;
  itemCount: number;
  subtotal: number;
  hasMealWithoutDrink: boolean;
  cartBumpTick: number;
}

const STORAGE_KEY = 'valco_cafe_cart_v1';

const CartContext = createContext<CartContextValue | undefined>(undefined);

function findVisibleCartTarget(): { x: number; y: number } | null {
  if (typeof document === 'undefined') return null;
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>('[data-cart-target="true"]'),
  );
  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    }
  }
  return {
    x: window.innerWidth - 56,
    y: 32,
  };
}

function FlyingCartBadge({
  token,
  onDone,
}: {
  token: FlyingCartToken;
  onDone: (id: number) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const el = ref.current;
    if (!el) {
      doneRef.current(token.id);
      return;
    }

    const dx = token.targetX - token.startX;
    const dy = token.targetY - token.startY;
    // Gentle upward arc control point so the item visibly arcs toward the cart
    const midX = dx * 0.48;
    const midY = Math.min(0, dy * 0.45) - 70;

    const anim = el.animate(
      [
        {
          transform: 'translate3d(-50%, -50%, 0) scale(1.05)',
          opacity: 0.98,
        },
        {
          transform: `translate3d(calc(-50% + ${midX}px), calc(-50% + ${midY}px), 0) scale(0.86)`,
          opacity: 0.95,
          offset: 0.48,
        },
        {
          transform: `translate3d(calc(-50% + ${dx}px), calc(-50% + ${dy}px), 0) scale(0.28)`,
          opacity: 0.25,
        },
      ],
      {
        duration: 620,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards',
      },
    );

    const finish = () => doneRef.current(token.id);
    anim.onfinish = finish;
    anim.oncancel = finish;

    return () => {
      anim.cancel();
    };
  }, [token]);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      style={{
        left: `${token.startX}px`,
        top: `${token.startY}px`,
      }}
      className="fixed z-[90] pointer-events-none w-14 h-14 rounded-full overflow-hidden border-2 border-[#C98A3E] bg-[#3D2817] shadow-xl flex items-center justify-center will-change-transform"
    >
      {token.imageUrl ? (
        <img
          src={token.imageUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <Coffee className="w-6 h-6 text-[#FAF6F0]" />
      )}
    </div>
  );
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [flyingTokens, setFlyingTokens] = useState<FlyingCartToken[]>([]);
  const [cartBumpTick, setCartBumpTick] = useState(0);
  const nextFlyIdRef = useRef(1);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore storage quota failures
    }
  }, [items]);

  const launchFlyToCart = useCallback(
    (product: Product, originEl?: HTMLElement | null) => {
      if (typeof window === 'undefined') return;
      const prefersReduced =
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced) {
        setCartBumpTick((t) => t + 1);
        return;
      }

      const target = findVisibleCartTarget();
      if (!target) {
        setCartBumpTick((t) => t + 1);
        return;
      }

      let startX = window.innerWidth / 2;
      let startY = window.innerHeight * 0.55;
      if (originEl) {
        const rect = originEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          startX = rect.left + rect.width / 2;
          startY = rect.top + rect.height / 2;
        }
      }

      const id = nextFlyIdRef.current++;
      setFlyingTokens((prev) => [
        ...prev.slice(-4),
        {
          id,
          imageUrl: product.imageUrl,
          label: product.name,
          startX,
          startY,
          targetX: target.x,
          targetY: target.y,
        },
      ]);
    },
    [],
  );

  const handleFlyDone = useCallback((id: number) => {
    setFlyingTokens((prev) => prev.filter((item) => item.id !== id));
    setCartBumpTick((t) => t + 1);
  }, []);

  const addItem = useCallback(
    (
      product: Product,
      selectedModifiers: SelectedCartModifier[],
      quantity = 1,
      originEl?: HTMLElement | null,
    ) => {
      const sortedIds = [...selectedModifiers]
        .map((m) => m.optionId)
        .sort()
        .join(',');
      const cartKey = `${product.id}::${sortedIds}`;
      const modSum = selectedModifiers.reduce((acc, m) => acc + m.priceDelta, 0);
      const unitPrice = Math.round((product.price + modSum) * 100) / 100;

      setItems((prev) => {
        const existing = prev.find((i) => i.cartKey === cartKey);
        if (existing) {
          return prev.map((i) =>
            i.cartKey === cartKey ? { ...i, quantity: i.quantity + quantity } : i,
          );
        }
        return [
          ...prev,
          {
            cartKey,
            productId: product.id,
            productName: product.name,
            imageUrl: product.imageUrl,
            basePrice: product.price,
            unitPrice,
            quantity,
            categorySlug: product.categorySlug,
            selectedModifiers,
          },
        ];
      });

      launchFlyToCart(product, originEl);
    },
    [launchFlyToCart],
  );

  const quickAddProduct = useCallback(
    (product: Product, originEl?: HTMLElement | null) => {
      const defaults: SelectedCartModifier[] = [];
      for (const mod of product.modifiers) {
        if (mod.isRequired) {
          const def =
            mod.options.find((o) => o.isDefault && o.isAvailable) ||
            mod.options.find((o) => o.isAvailable);
          if (def) {
            defaults.push({
              modifierId: mod.id,
              modifierName: mod.name,
              optionId: def.id,
              optionName: def.name,
              priceDelta: def.priceDelta,
            });
          }
        }
      }
      addItem(product, defaults, 1, originEl);
    },
    [addItem],
  );

  const updateQuantity = useCallback((cartKey: string, quantity: number) => {
    if (quantity <= 0) {
      setItems((prev) => prev.filter((i) => i.cartKey !== cartKey));
      return;
    }
    setItems((prev) => prev.map((i) => (i.cartKey === cartKey ? { ...i, quantity } : i)));
  }, []);

  const removeItem = useCallback((cartKey: string) => {
    setItems((prev) => prev.filter((i) => i.cartKey !== cartKey));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const itemCount = useMemo(() => items.reduce((acc, i) => acc + i.quantity, 0), [items]);
  const subtotal = useMemo(
    () => Math.round(items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0) * 100) / 100,
    [items],
  );

  const hasMealWithoutDrink = useMemo(() => {
    const mealSlugs = new Set([
      'rice-meals',
      'pasta-ramyun',
      'snacks-salads',
      'vegetarian-picks',
      'best-sellers',
    ]);
    const drinkSlugs = new Set(['coffee-espresso', 'matcha-smoothies', 'fruit-sodas']);
    const hasMeal = items.some((i) => mealSlugs.has(i.categorySlug));
    const hasDrink = items.some((i) => drinkSlugs.has(i.categorySlug));
    return hasMeal && !hasDrink;
  }, [items]);

  return (
    <CartContext.Provider
      value={{
        items,
        drawerOpen,
        setDrawerOpen,
        addItem,
        quickAddProduct,
        updateQuantity,
        removeItem,
        clearCart,
        itemCount,
        subtotal,
        hasMealWithoutDrink,
        cartBumpTick,
      }}
    >
      {children}
      {flyingTokens.map((token) => (
        <FlyingCartBadge key={token.id} token={token} onDone={handleFlyDone} />
      ))}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
