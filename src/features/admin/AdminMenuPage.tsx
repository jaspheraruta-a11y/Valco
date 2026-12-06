import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Upload, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../providers/AuthProvider';
import { useStore } from '../../providers/StoreProvider';
import { apiRequest } from '../../lib/api';
import type { Category, Product } from '../../types/cafe';
import {
  Button,
  FieldLabel,
  Input,
  Modal,
  SafeImage,
  Select,
  Textarea,
} from '../../components/ui/primitives';
import { formatPhp } from '../../lib/utils';

interface ModifierDraft {
  name: string;
  selectionType: 'single' | 'multiple';
  isRequired: boolean;
  options: Array<{ name: string; priceDelta: number; isDefault: boolean; isAvailable: boolean }>;
}

export function AdminMenuPage() {
  const { getFreshToken } = useAuth();
  const { refresh: refreshStorefront } = useStore();
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  // Modal editor state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState(159);
  const [imageUrl, setImageUrl] = useState('');
  const [productType, setProductType] = useState<'menu' | 'group_meal' | 'party_platter'>('menu');
  const [servingSize, setServingSize] = useState('');
  const [includedText, setIncludedText] = useState('');
  const [isAvailable, setIsAvailable] = useState(true);
  const [isBestSeller, setIsBestSeller] = useState(false);
  const [isVegetarian, setIsVegetarian] = useState(false);
  const [isComboUpsell, setIsComboUpsell] = useState(false);
  const [modifiers, setModifiers] = useState<ModifierDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    try {
      const token = await getFreshToken();
      const res = await apiRequest<{ categories: Category[]; products: Product[] }>(
        '/api/admin/catalog',
        { token },
      );
      setCategories(res.categories);
      setProducts(res.products);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load catalog.');
    } finally {
      setLoading(false);
    }
  }, [getFreshToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      `${p.name} ${p.categoryName} ${p.productType}`.toLowerCase().includes(q),
    );
  }, [products, query]);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setCategoryId(categories[0]?.id || '');
    setDescription('');
    setPrice(159);
    setImageUrl('');
    setProductType('menu');
    setServingSize('');
    setIncludedText('');
    setIsAvailable(true);
    setIsBestSeller(false);
    setIsVegetarian(false);
    setIsComboUpsell(false);
    setModifiers([]);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditingId(p.id);
    setName(p.name);
    setCategoryId(p.categoryId);
    setDescription(p.description);
    setPrice(p.price);
    setImageUrl(p.imageUrl || '');
    setProductType(p.productType);
    setServingSize(p.servingSize || '');
    setIncludedText((p.includedItems || []).join('\n'));
    setIsAvailable(p.isAvailable);
    setIsBestSeller(p.isBestSeller);
    setIsVegetarian(p.isVegetarian);
    setIsComboUpsell(p.isComboUpsell);
    setModifiers(
      p.modifiers.map((m) => ({
        name: m.name,
        selectionType: m.selectionType,
        isRequired: m.isRequired,
        options: m.options.map((o) => ({
          name: o.name,
          priceDelta: o.priceDelta,
          isDefault: o.isDefault,
          isAvailable: o.isAvailable,
        })),
      })),
    );
    setModalOpen(true);
  };

  const handleImageUpload = async (file: File) => {
    setUploading(true);
    try {
      const token = await getFreshToken();
      const fd = new FormData();
      fd.append('image', file);
      const res = await apiRequest<{ url: string }>('/api/admin/upload', {
        method: 'POST',
        token,
        body: fd,
        isFormData: true,
      });
      setImageUrl(res.url);
      toast.success('Photo uploaded!');
    } catch (err: any) {
      toast.error(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const token = await getFreshToken();
      const payload = {
        categoryId,
        name,
        description,
        price: Number(price),
        imageUrl: imageUrl || null,
        productType,
        servingSize: servingSize || null,
        includedItems: includedText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        isAvailable,
        isBestSeller,
        isVegetarian,
        isComboUpsell,
        displayOrder: 0,
        modifiers: modifiers.filter((m) => m.name.trim() && m.options.length > 0),
      };

      if (editingId) {
        await apiRequest(`/api/admin/products/${editingId}`, {
          method: 'PUT',
          token,
          body: payload,
        });
        toast.success('Product updated');
      } else {
        await apiRequest('/api/admin/products', {
          method: 'POST',
          token,
          body: payload,
        });
        toast.success('Product created');
      }
      setModalOpen(false);
      await load();
      await refreshStorefront();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const toggleFlag = async (
    id: string,
    field: 'isAvailable' | 'isBestSeller' | 'isVegetarian',
    value: boolean,
  ) => {
    try {
      const token = await getFreshToken();
      await apiRequest(`/api/admin/products/${id}/toggle`, {
        method: 'PATCH',
        token,
        body: { [field]: value },
      });
      await load();
      await refreshStorefront();
      toast.success('Menu updated live on storefront');
    } catch (err: any) {
      toast.error(err.message || 'Failed to update flag.');
    }
  };

  const deleteProduct = async (id: string, prodName: string) => {
    try {
      const token = await getFreshToken();
      await apiRequest(`/api/admin/products/${id}`, { method: 'DELETE', token });
      toast.success(`Deleted ${prodName}`);
      await load();
      await refreshStorefront();
    } catch (err: any) {
      toast.error(err.message || 'Could not delete product.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">Menu Management</h1>
          <p className="text-sm text-[#82776D] mt-1">
            Toggle Sold Out status, update prices, manage modifiers, and upload product photos.
          </p>
        </div>
        <Button onClick={openCreate} className="w-full sm:w-auto">
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </Button>
      </div>

      <div className="relative w-full sm:max-w-sm">
        <Search className="w-4 h-4 text-[#82776D] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by product or category…"
          className="pl-10"
        />
      </div>

      {loading ? (
        <p className="text-sm text-[#82776D]">Loading menu…</p>
      ) : (
        <div className="bg-white border border-[#E8DDD0] rounded-xl overflow-hidden">
          {/* Mobile stacked product cards */}
          <div className="md:hidden divide-y divide-[#E8DDD0]">
            {filtered.map((p) => (
              <div key={p.id} className="p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#EFE7DC] shrink-0">
                    <SafeImage src={p.imageUrl} alt={p.name} className="w-full h-full" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-sm text-[#3D2817] leading-snug">{p.name}</p>
                      <span className="font-mono text-sm font-semibold text-[#3D2817] tabular-nums shrink-0">
                        {formatPhp(p.price)}
                      </span>
                    </div>
                    <p className="text-xs text-[#82776D] mt-0.5">
                      {p.categoryName} · {p.modifiers.length} modifiers
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8DDD0]/70">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void toggleFlag(p.id, 'isAvailable', !p.isAvailable)}
                      className={`min-h-[36px] text-xs font-semibold px-2.5 py-1 rounded-md border ${
                        p.isAvailable
                          ? 'border-[#5B7A43]/40 text-[#5B7A43] bg-[#5B7A43]/10'
                          : 'border-[#A63A2B]/40 text-[#A63A2B] bg-[#A63A2B]/10'
                      }`}
                    >
                      {p.isAvailable ? 'Available' : 'Sold Out'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleFlag(p.id, 'isBestSeller', !p.isBestSeller)}
                      className={`min-h-[36px] px-2 text-xs underline-offset-2 ${
                        p.isBestSeller
                          ? 'text-[#C98A3E] font-semibold underline'
                          : 'text-[#82776D]/75'
                      }`}
                    >
                      Best Seller
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleFlag(p.id, 'isVegetarian', !p.isVegetarian)}
                      className={`min-h-[36px] px-2 text-xs underline-offset-2 ${
                        p.isVegetarian
                          ? 'text-[#5B7A43] font-semibold underline'
                          : 'text-[#82776D]/75'
                      }`}
                    >
                      Veg
                    </button>
                  </div>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      aria-label={`Edit ${p.name}`}
                      className="w-10 h-10 flex items-center justify-center rounded-lg border border-[#E8DDD0] text-[#3D2817] hover:bg-[#EFE7DC]"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteProduct(p.id, p.name)}
                      aria-label={`Delete ${p.name}`}
                      className="w-10 h-10 flex items-center justify-center rounded-lg border border-[#E8DDD0] text-[#A63A2B] hover:bg-[#A63A2B]/10"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left min-w-[680px]">
              <thead>
                <tr className="border-b border-[#E8DDD0] text-xs text-[#82776D] bg-[#FAF6F0]">
                  <th className="py-3 px-4 font-medium">Product</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium text-right">Price</th>
                  <th className="py-3 px-4 font-medium">Availability</th>
                  <th className="py-3 px-4 font-medium">Flags</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DDD0]/70">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-[#FAF6F0]/50">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-[#EFE7DC] shrink-0">
                          <SafeImage src={p.imageUrl} alt={p.name} className="w-full h-full" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-[#3D2817] truncate max-w-[220px]">{p.name}</p>
                          <p className="text-xs text-[#82776D]">
                            {p.modifiers.length} modifier groups · {p.productType.replace('_', ' ')}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#82776D]">{p.categoryName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium">
                      {formatPhp(p.price)}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => void toggleFlag(p.id, 'isAvailable', !p.isAvailable)}
                        className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                          p.isAvailable
                            ? 'border-[#5B7A43]/40 text-[#5B7A43] bg-[#5B7A43]/10'
                            : 'border-[#A63A2B]/40 text-[#A63A2B] bg-[#A63A2B]/10'
                        }`}
                      >
                        {p.isAvailable ? 'Available' : 'Sold Out'}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => void toggleFlag(p.id, 'isBestSeller', !p.isBestSeller)}
                          className={`underline-offset-2 ${
                            p.isBestSeller
                              ? 'text-[#C98A3E] font-semibold underline'
                              : 'text-[#82776D]/60 hover:text-[#30251D]'
                          }`}
                        >
                          Best Seller
                        </button>
                        <span className="text-[#E8DDD0]">·</span>
                        <button
                          type="button"
                          onClick={() => void toggleFlag(p.id, 'isVegetarian', !p.isVegetarian)}
                          className={`underline-offset-2 ${
                            p.isVegetarian
                              ? 'text-[#5B7A43] font-semibold underline'
                              : 'text-[#82776D]/60 hover:text-[#30251D]'
                          }`}
                        >
                          Veg
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          aria-label={`Edit ${p.name}`}
                          className="p-2 rounded-lg text-[#3D2817] hover:bg-[#EFE7DC]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteProduct(p.id, p.name)}
                          aria-label={`Delete ${p.name}`}
                          className="p-2 rounded-lg text-[#A63A2B] hover:bg-[#A63A2B]/10"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Product + Modifiers Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Product' : 'Add New Product'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="p-4 sm:p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Product Name</FieldLabel>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <FieldLabel required>Category</FieldLabel>
              <Select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.sectionType})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <FieldLabel required>Price (PHP)</FieldLabel>
              <Input
                type="number"
                step="0.01"
                min={1}
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <FieldLabel required>Product Type</FieldLabel>
              <Select
                value={productType}
                onChange={(e) => setProductType(e.target.value as any)}
              >
                <option value="menu">Everyday Menu</option>
                <option value="group_meal">Group Meal</option>
                <option value="party_platter">Party Platter</option>
              </Select>
            </div>
            <div>
              <FieldLabel>Serving Size (optional)</FieldLabel>
              <Input
                value={servingSize}
                onChange={(e) => setServingSize(e.target.value)}
                placeholder="e.g. 8–10 persons"
              />
            </div>
          </div>

          <div>
            <FieldLabel required>Description</FieldLabel>
            <Textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </div>

          {/* Photo upload or URL */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-8">
              <FieldLabel>Product Image URL</FieldLabel>
              <Input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="/uploads/... or /src/assets/images/..."
              />
            </div>
            <div className="sm:col-span-4">
              <label className="flex items-center justify-center gap-2 h-11 px-3 rounded-lg border border-dashed border-[#C98A3E] bg-[#FAF6F0] text-xs font-medium text-[#3D2817] cursor-pointer">
                <Upload className="w-4 h-4 text-[#C98A3E]" />
                <span>{uploading ? 'Uploading…' : 'Upload Photo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImageUpload(f);
                  }}
                />
              </label>
            </div>
          </div>

          {(productType === 'group_meal' || productType === 'party_platter') && (
            <div>
              <FieldLabel>Included Items (one per line)</FieldLabel>
              <Textarea
                rows={3}
                value={includedText}
                onChange={(e) => setIncludedText(e.target.value)}
                placeholder="4 Rice Bowls&#10;1 Sharing Pasta"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isAvailable}
                onChange={(e) => setIsAvailable(e.target.checked)}
                className="accent-[#3D2817]"
              />
              Available
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isBestSeller}
                onChange={(e) => setIsBestSeller(e.target.checked)}
                className="accent-[#3D2817]"
              />
              Best Seller
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isVegetarian}
                onChange={(e) => setIsVegetarian(e.target.checked)}
                className="accent-[#3D2817]"
              />
              Vegetarian
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isComboUpsell}
                onChange={(e) => setIsComboUpsell(e.target.checked)}
                className="accent-[#3D2817]"
              />
              Comfort Combo Upsell Drink
            </label>
          </div>

          {/* Modifiers Builder */}
          <div className="pt-4 border-t border-[#E8DDD0] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-sans text-sm font-semibold text-[#3D2817]">
                Customization Modifiers
              </h3>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setModifiers((prev) => [
                    ...prev,
                    {
                      name: 'Add-ons',
                      selectionType: 'multiple',
                      isRequired: false,
                      options: [{ name: 'Extra Topping', priceDelta: 25, isDefault: false, isAvailable: true }],
                    },
                  ])
                }
              >
                + Add Modifier Group
              </Button>
            </div>

            {modifiers.map((mod, mIdx) => (
              <div
                key={mIdx}
                className="p-3.5 sm:p-4 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-5">
                    <Input
                      value={mod.name}
                      onChange={(e) => {
                        const copy = [...modifiers];
                        copy[mIdx].name = e.target.value;
                        setModifiers(copy);
                      }}
                      placeholder="Group name (e.g. Flavor)"
                      className="h-10 sm:h-9 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Select
                      value={mod.selectionType}
                      onChange={(e) => {
                        const copy = [...modifiers];
                        copy[mIdx].selectionType = e.target.value as any;
                        setModifiers(copy);
                      }}
                      className="h-10 sm:h-9 text-xs"
                    >
                      <option value="single">Single Choice</option>
                      <option value="multiple">Multiple Choice</option>
                    </Select>
                  </div>
                  <div className="sm:col-span-4 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={mod.isRequired}
                        onChange={(e) => {
                          const copy = [...modifiers];
                          copy[mIdx].isRequired = e.target.checked;
                          setModifiers(copy);
                        }}
                      />
                      Required
                    </label>
                    <button
                      type="button"
                      onClick={() => setModifiers((prev) => prev.filter((_, i) => i !== mIdx))}
                      className="text-xs text-[#A63A2B] hover:underline py-1"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="space-y-2 pl-2 border-l border-[#E8DDD0]">
                  {mod.options.map((opt, oIdx) => (
                    <div key={oIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <Input
                        value={opt.name}
                        onChange={(e) => {
                          const copy = [...modifiers];
                          copy[mIdx].options[oIdx].name = e.target.value;
                          setModifiers(copy);
                        }}
                        placeholder="Option name"
                        className="sm:col-span-6 h-9 sm:h-8 text-xs"
                      />
                      <div className="grid grid-cols-2 sm:contents gap-2 items-center">
                        <Input
                          type="number"
                          min={0}
                          value={opt.priceDelta}
                          onChange={(e) => {
                            const copy = [...modifiers];
                            copy[mIdx].options[oIdx].priceDelta = Number(e.target.value) || 0;
                            setModifiers(copy);
                          }}
                          placeholder="+₱"
                          className="sm:col-span-3 h-9 sm:h-8 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const copy = [...modifiers];
                            copy[mIdx].options = copy[mIdx].options.filter((_, i) => i !== oIdx);
                            setModifiers(copy);
                          }}
                          className="sm:col-span-3 text-xs text-[#A63A2B] text-right py-1"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const copy = [...modifiers];
                      copy[mIdx].options.push({
                        name: '',
                        priceDelta: 0,
                        isDefault: false,
                        isAvailable: true,
                      });
                      setModifiers(copy);
                    }}
                    className="text-xs font-medium text-[#3D2817] hover:underline py-1"
                  >
                    + Add Option
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-[#E8DDD0]">
            <Button variant="outline" onClick={() => setModalOpen(false)} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button type="submit" disabled={saving} className="w-full sm:w-auto">
              {saving ? 'Saving…' : 'Save Product'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
