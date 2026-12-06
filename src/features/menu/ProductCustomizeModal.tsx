import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Check } from 'lucide-react';
import { toast } from 'sonner';
import type { Product, SelectedCartModifier } from '../../types/cafe';
import { useCart } from '../../providers/CartProvider';
import { Button, Modal, SafeImage } from '../../components/ui/primitives';
import { formatPhp } from '../../lib/utils';

interface ProductCustomizeModalProps {
  product: Product | null;
  onClose: () => void;
}

export function ProductCustomizeModal({ product, onClose }: ProductCustomizeModalProps) {
  const { addItem } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [selectedByModifier, setSelectedByModifier] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!product) return;
    setQuantity(1);
    const initial: Record<string, string[]> = {};
    for (const mod of product.modifiers) {
      if (mod.selectionType === 'single') {
        const def =
          mod.options.find((o) => o.isDefault && o.isAvailable) ||
          (mod.isRequired ? mod.options.find((o) => o.isAvailable) : undefined);
        initial[mod.id] = def ? [def.id] : [];
      } else {
        initial[mod.id] = mod.options
          .filter((o) => o.isDefault && o.isAvailable)
          .map((o) => o.id);
      }
    }
    setSelectedByModifier(initial);
  }, [product]);

  const selectedModifiers = useMemo<SelectedCartModifier[]>(() => {
    if (!product) return [];
    const list: SelectedCartModifier[] = [];
    for (const mod of product.modifiers) {
      const pickedIds = selectedByModifier[mod.id] || [];
      for (const opt of mod.options) {
        if (pickedIds.includes(opt.id)) {
          list.push({
            modifierId: mod.id,
            modifierName: mod.name,
            optionId: opt.id,
            optionName: opt.name,
            priceDelta: opt.priceDelta,
          });
        }
      }
    }
    return list;
  }, [product, selectedByModifier]);

  const unitPrice = useMemo(() => {
    if (!product) return 0;
    const modSum = selectedModifiers.reduce((acc, m) => acc + m.priceDelta, 0);
    return Math.round((product.price + modSum) * 100) / 100;
  }, [product, selectedModifiers]);

  const missingRequired = useMemo(() => {
    if (!product) return false;
    return product.modifiers.some(
      (mod) => mod.isRequired && (selectedByModifier[mod.id] || []).length === 0,
    );
  }, [product, selectedByModifier]);

  if (!product) return null;

  const toggleOption = (modId: string, optionId: string, selectionType: 'single' | 'multiple') => {
    setSelectedByModifier((prev) => {
      const current = prev[modId] || [];
      if (selectionType === 'single') {
        return { ...prev, [modId]: [optionId] };
      }
      if (current.includes(optionId)) {
        return { ...prev, [modId]: current.filter((id) => id !== optionId) };
      }
      return { ...prev, [modId]: [...current, optionId] };
    });
  };

  const handleConfirm = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!product.isAvailable) return;
    if (missingRequired) {
      toast.error('Please select all required options first.');
      return;
    }
    addItem(product, selectedModifiers, quantity, e.currentTarget);
    toast.success(`Added ${quantity} × ${product.name} to cart`);
    onClose();
  };

  return (
    <Modal
      open={Boolean(product)}
      onClose={onClose}
      title={product.name}
      subtitle={`${product.categoryName}${product.isVegetarian ? ' · Vegetarian' : ''}${
        product.isBestSeller ? ' · Best Seller' : ''
      }`}
      maxWidthClass="max-w-xl"
    >
      <div className="p-4 sm:p-5 space-y-5">
        <div className="aspect-[16/10] w-full rounded-lg overflow-hidden bg-[#EFE7DC]">
          <SafeImage
            src={product.imageUrl}
            alt={product.name}
            fallbackTitle={product.name}
            className="w-full h-full"
          />
        </div>

        <div>
          <p className="text-sm text-[#30251D]/85 leading-relaxed">{product.description}</p>
          {product.includedItems && product.includedItems.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[#E8DDD0]">
              <p className="text-xs font-semibold text-[#3D2817] mb-1.5">
                Includes ({product.servingSize || 'Sharing Set'}):
              </p>
              <ul className="space-y-1 text-sm text-[#82776D]">
                {product.includedItems.map((line, i) => (
                  <li key={i}>· {line}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Modifiers */}
        {product.modifiers.length > 0 && (
          <div className="space-y-5 pt-2 border-t border-[#E8DDD0]">
            {product.modifiers.map((mod) => {
              const selectedIds = selectedByModifier[mod.id] || [];
              return (
                <div key={mod.id}>
                  <div className="flex items-baseline justify-between mb-2">
                    <h3 className="font-sans text-sm font-semibold text-[#3D2817]">{mod.name}</h3>
                    <span className="text-xs text-[#82776D]">
                      {mod.isRequired ? 'Required · Choose 1' : 'Optional · Select any'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {mod.options.map((opt) => {
                      const active = selectedIds.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!opt.isAvailable}
                          onClick={() => toggleOption(mod.id, opt.id, mod.selectionType)}
                          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg border text-left text-sm transition-colors ${
                            !opt.isAvailable
                              ? 'border-[#E8DDD0] bg-[#FAF6F0] text-[#82776D]/60 line-through cursor-not-allowed'
                              : active
                                ? 'border-[#3D2817] bg-[#FAF6F0] text-[#3D2817] font-medium'
                                : 'border-[#E8DDD0] bg-white text-[#30251D] hover:border-[#C98A3E]'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 ${
                                active
                                  ? 'border-[#3D2817] bg-[#3D2817] text-white'
                                  : 'border-[#82776D]/50 bg-white'
                              }`}
                            >
                              {active && <Check className="w-3 h-3" />}
                            </span>
                            <span className="truncate">{opt.name}</span>
                          </span>
                          <span className="font-mono text-xs tabular-nums text-[#82776D] shrink-0">
                            {opt.priceDelta > 0 ? `+${formatPhp(opt.priceDelta)}` : 'Included'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sticky Modal Action Bar */}
      <div className="sticky bottom-0 bg-white border-t border-[#E8DDD0] px-4 sm:px-5 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
        <div className="inline-flex items-center justify-between sm:justify-start border border-[#E8DDD0] rounded-lg bg-[#FAF6F0] self-start">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            aria-label="Decrease quantity"
            className="w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center text-[#3D2817] hover:bg-[#E8DDD0]/50 rounded-l-lg touch-manipulation"
          >
            <Minus className="w-4 h-4" />
          </button>
          <span className="w-10 text-center font-mono text-sm font-semibold tabular-nums">
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(25, q + 1))}
            aria-label="Increase quantity"
            className="w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center text-[#3D2817] hover:bg-[#E8DDD0]/50 rounded-r-lg touch-manipulation"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <Button
          onClick={handleConfirm}
          disabled={!product.isAvailable || missingRequired}
          className="w-full sm:flex-1"
        >
          {product.isAvailable
            ? `Add to Cart · ${formatPhp(unitPrice * quantity)}`
            : 'Currently Sold Out'}
        </Button>
      </div>
    </Modal>
  );
}
