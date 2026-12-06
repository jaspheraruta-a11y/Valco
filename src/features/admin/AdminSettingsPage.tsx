import React, { useCallback, useEffect, useState } from 'react';
import { Save, Upload, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../providers/AuthProvider';
import { useStore } from '../../providers/StoreProvider';
import { apiRequest } from '../../lib/api';
import type { DeliveryZone, SpecialClosure, StoreHour, StoreSettings } from '../../types/cafe';
import { Button, FieldLabel, Input, SafeImage } from '../../components/ui/primitives';

export function AdminSettingsPage() {
  const { getFreshToken } = useAuth();
  const { refresh: refreshStorefront } = useStore();

  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [hours, setHours] = useState<StoreHour[]>([]);
  const [closures, setClosures] = useState<SpecialClosure[]>([]);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingHours, setSavingHours] = useState(false);

  // Add closure inputs
  const [closureDate, setClosureDate] = useState('');
  const [closureReason, setClosureReason] = useState('');

  // Add delivery zone inputs
  const [zoneBarangay, setZoneBarangay] = useState('');
  const [zoneFee, setZoneFee] = useState(55);
  const [zoneEta, setZoneEta] = useState(30);

  const load = useCallback(async () => {
    const token = await getFreshToken();
    const res = await apiRequest<{
      settings: StoreSettings;
      hours: StoreHour[];
      closures: SpecialClosure[];
      deliveryZones: DeliveryZone[];
    }>('/api/admin/settings', { token });
    setSettings(res.settings);
    setHours(res.hours);
    setClosures(res.closures);
    setZones(res.deliveryZones);
  }, [getFreshToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    try {
      const token = await getFreshToken();
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        token,
        body: {
          cafeName: settings.cafeName,
          tagline: settings.tagline,
          phoneNumber: settings.phoneNumber,
          address: settings.address,
          city: settings.city,
          facebookUrl: settings.facebookUrl,
          instagramUrl: settings.instagramUrl,
          isTemporarilyClosed: settings.isTemporarilyClosed,
          temporaryClosureMessage: settings.temporaryClosureMessage || '',
          isOnlineOrderingPaused: settings.isOnlineOrderingPaused,
          pauseMessage: settings.pauseMessage || '',
          isDeliveryEnabled: settings.isDeliveryEnabled,
          defaultDeliveryFee: Number(settings.defaultDeliveryFee),
          estimatedPrepMinutes: Number(settings.estimatedPrepMinutes),
          platterLeadTimeHours: Number(settings.platterLeadTimeHours),
          platterDownpaymentPercent: Number(settings.platterDownpaymentPercent),
          paymentQrUrl: settings.paymentQrUrl || '',
          paymentAccountName: settings.paymentAccountName || '',
          paymentAccountNumber: settings.paymentAccountNumber || '',
          cateringStartingPrice: Number(settings.cateringStartingPrice),
        },
      });
      toast.success('Store settings saved & published live!');
      await refreshStorefront();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveHours = async () => {
    setSavingHours(true);
    try {
      const token = await getFreshToken();
      await apiRequest('/api/admin/store-hours', {
        method: 'PUT',
        token,
        body: { hours },
      });
      toast.success('Operating hours & kitchen cutoffs updated!');
      await refreshStorefront();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save operating hours.');
    } finally {
      setSavingHours(false);
    }
  };

  const handleQrUpload = async (file: File) => {
    if (!settings) return;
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
      setSettings({ ...settings, paymentQrUrl: res.url });
      toast.success('Payment QR uploaded! Click Save Store Settings to publish.');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const addClosure = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = await getFreshToken();
      await apiRequest('/api/admin/closures', {
        method: 'POST',
        token,
        body: { closureDate, reason: closureReason, isFullDay: true },
      });
      setClosureDate('');
      setClosureReason('');
      toast.success('Holiday closure added');
      await load();
      await refreshStorefront();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const removeClosure = async (id: string) => {
    const token = await getFreshToken();
    await apiRequest(`/api/admin/closures/${id}`, { method: 'DELETE', token });
    await load();
    await refreshStorefront();
  };

  const addZone = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = await getFreshToken();
      await apiRequest('/api/admin/delivery-zones', {
        method: 'POST',
        token,
        body: { barangay: zoneBarangay, fee: zoneFee, estimatedMinutes: zoneEta, isActive: true },
      });
      setZoneBarangay('');
      toast.success('Delivery zone saved');
      await load();
      await refreshStorefront();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const removeZone = async (id: string) => {
    const token = await getFreshToken();
    await apiRequest(`/api/admin/delivery-zones/${id}`, { method: 'DELETE', token });
    await load();
    await refreshStorefront();
  };

  if (!settings) {
    return <p className="text-sm text-[#82776D]">Loading store settings…</p>;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-serif text-fluid-page font-semibold text-[#3D2817]">Store Settings</h1>
        <p className="text-sm text-[#82776D] mt-1">
          All updates immediately reflect on the VALCO Cafe customer storefront and checkout rules.
        </p>
      </div>

      {/* 1. Core Business Profile, Live Toggles & Payment QR */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-6 space-y-6"
      >
        <h2 className="font-serif text-xl font-semibold text-[#3D2817]">
          Business Details & Ordering Controls
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <FieldLabel required>Official Cafe Name</FieldLabel>
            <Input
              value={settings.cafeName}
              onChange={(e) => setSettings({ ...settings, cafeName: e.target.value })}
              required
            />
          </div>
          <div>
            <FieldLabel required>Official Phone Number</FieldLabel>
            <Input
              value={settings.phoneNumber}
              onChange={(e) => setSettings({ ...settings, phoneNumber: e.target.value })}
              required
            />
          </div>
          <div className="md:col-span-2">
            <FieldLabel required>Complete Business Address</FieldLabel>
            <Input
              value={settings.address}
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              required
            />
          </div>
          <div>
            <FieldLabel>Facebook Page URL</FieldLabel>
            <Input
              value={settings.facebookUrl}
              onChange={(e) => setSettings({ ...settings, facebookUrl: e.target.value })}
            />
          </div>
          <div>
            <FieldLabel>Instagram Page URL</FieldLabel>
            <Input
              value={settings.instagramUrl}
              onChange={(e) => setSettings({ ...settings, instagramUrl: e.target.value })}
            />
          </div>
        </div>

        {/* Live Emergency / Operational Toggles */}
        <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#E8DDD0] space-y-3">
          <p className="text-xs font-semibold text-[#3D2817]">Live Store Controls</p>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.isTemporarilyClosed}
                onChange={(e) =>
                  setSettings({ ...settings, isTemporarilyClosed: e.target.checked })
                }
                className="accent-[#A63A2B]"
              />
              Temporary Store Closure
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.isOnlineOrderingPaused}
                onChange={(e) =>
                  setSettings({ ...settings, isOnlineOrderingPaused: e.target.checked })
                }
                className="accent-[#C98A3E]"
              />
              Pause Online Ordering
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.isDeliveryEnabled}
                onChange={(e) =>
                  setSettings({ ...settings, isDeliveryEnabled: e.target.checked })
                }
                className="accent-[#5B7A43]"
              />
              Valencia City Delivery Enabled
            </label>
          </div>
        </div>

        {/* Fees, Lead Time & Catering Rules */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <FieldLabel>Default Delivery Fee (₱)</FieldLabel>
            <Input
              type="number"
              min={0}
              value={settings.defaultDeliveryFee}
              onChange={(e) =>
                setSettings({ ...settings, defaultDeliveryFee: Number(e.target.value) })
              }
            />
          </div>
          <div>
            <FieldLabel>Est. Prep Time (mins)</FieldLabel>
            <Input
              type="number"
              min={5}
              value={settings.estimatedPrepMinutes}
              onChange={(e) =>
                setSettings({ ...settings, estimatedPrepMinutes: Number(e.target.value) })
              }
            />
          </div>
          <div>
            <FieldLabel>Platter Lead Time (hrs)</FieldLabel>
            <Input
              type="number"
              min={1}
              value={settings.platterLeadTimeHours}
              onChange={(e) =>
                setSettings({ ...settings, platterLeadTimeHours: Number(e.target.value) })
              }
            />
          </div>
          <div>
            <FieldLabel>Platter Downpayment (%)</FieldLabel>
            <Input
              type="number"
              min={0}
              max={100}
              value={settings.platterDownpaymentPercent}
              onChange={(e) =>
                setSettings({ ...settings, platterDownpaymentPercent: Number(e.target.value) })
              }
            />
          </div>
          <div>
            <FieldLabel>Catering Start Price (₱)</FieldLabel>
            <Input
              type="number"
              min={0}
              value={settings.cateringStartingPrice}
              onChange={(e) =>
                setSettings({ ...settings, cateringStartingPrice: Number(e.target.value) })
              }
            />
          </div>
        </div>

        {/* Payment QR Settings */}
        <div className="pt-4 border-t border-[#E8DDD0] grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-4">
            <FieldLabel>QR Account Name</FieldLabel>
            <Input
              value={settings.paymentAccountName || ''}
              onChange={(e) => setSettings({ ...settings, paymentAccountName: e.target.value })}
            />
          </div>
          <div className="md:col-span-4">
            <FieldLabel>GCash / Maya Account Number</FieldLabel>
            <Input
              value={settings.paymentAccountNumber || ''}
              onChange={(e) => setSettings({ ...settings, paymentAccountNumber: e.target.value })}
            />
          </div>
          <div className="md:col-span-4 flex items-end gap-3">
            {settings.paymentQrUrl && (
              <div className="w-11 h-11 rounded border border-[#E8DDD0] overflow-hidden shrink-0">
                <SafeImage src={settings.paymentQrUrl} alt="QR" className="w-full h-full" />
              </div>
            )}
            <label className="flex-1 flex items-center justify-center gap-2 h-11 px-3 rounded-lg border border-dashed border-[#C98A3E] bg-[#FAF6F0] text-xs font-medium text-[#3D2817] cursor-pointer">
              <Upload className="w-4 h-4 text-[#C98A3E]" />
              <span>Upload Payment QR</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleQrUpload(f);
                }}
              />
            </label>
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" disabled={savingSettings} className="w-full sm:w-auto">
            <Save className="w-4 h-4" />
            <span>{savingSettings ? 'Saving…' : 'Save Store Settings'}</span>
          </Button>
        </div>
      </form>

      {/* 2. Weekly Operating Schedule & Separate Kitchen Cutoffs */}
      <section className="bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-serif text-xl font-semibold text-[#3D2817]">
              Operating Hours & Last-Order Cutoffs (Asia/Manila)
            </h2>
            <p className="text-xs text-[#82776D] mt-0.5">
              Supports overnight shifts (closing time earlier than opening time rolls into next day).
            </p>
          </div>
          <Button
            onClick={() => void handleSaveHours()}
            disabled={savingHours}
            className="w-full sm:w-auto"
          >
            <Save className="w-4 h-4" />
            <span>{savingHours ? 'Saving…' : 'Save Schedule'}</span>
          </Button>
        </div>

        {/* Mobile / Tablet stacked per-day cards */}
        <div className="lg:hidden space-y-3">
          {hours.map((h, idx) => (
            <div
              key={h.dayOfWeek}
              className="rounded-xl border border-[#E8DDD0] bg-[#FAF6F0]/60 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm text-[#3D2817]">{h.dayName}</span>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3D2817] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={h.isOpen}
                    onChange={(e) => {
                      const next = [...hours];
                      next[idx] = { ...h, isOpen: e.target.checked };
                      setHours(next);
                    }}
                    className="accent-[#3D2817]"
                  />
                  <span>{h.isOpen ? 'Open' : 'Closed'}</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    { field: 'openTime', label: 'Store Open' },
                    { field: 'closeTime', label: 'Store Close' },
                    { field: 'dineInLastOrder', label: 'Dine-In Cutoff' },
                    { field: 'pickupLastOrder', label: 'Pickup Cutoff' },
                    { field: 'deliveryLastOrder', label: 'Delivery Cutoff' },
                  ] as const
                ).map(({ field, label }) => (
                  <div key={field}>
                    <label className="block text-[11px] text-[#82776D] mb-1">{label}</label>
                    <Input
                      type="time"
                      disabled={!h.isOpen}
                      value={h[field]}
                      onChange={(e) => {
                        const next = [...hours];
                        next[idx] = { ...h, [field]: e.target.value };
                        setHours(next);
                      }}
                      className="h-10 text-xs font-mono"
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop schedule table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[700px]">
            <thead>
              <tr className="border-b border-[#E8DDD0] text-[#82776D]">
                <th className="py-2 pr-3 font-medium">Day</th>
                <th className="py-2 pr-3 font-medium">Open?</th>
                <th className="py-2 pr-3 font-medium">Store Open</th>
                <th className="py-2 pr-3 font-medium">Store Close</th>
                <th className="py-2 pr-3 font-medium">Dine-In Cutoff</th>
                <th className="py-2 pr-3 font-medium">Pickup Cutoff</th>
                <th className="py-2 font-medium">Delivery Cutoff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8DDD0]/70">
              {hours.map((h, idx) => (
                <tr key={h.dayOfWeek}>
                  <td className="py-2.5 pr-3 font-semibold text-[#3D2817]">{h.dayName}</td>
                  <td className="py-2.5 pr-3">
                    <input
                      type="checkbox"
                      checked={h.isOpen}
                      onChange={(e) => {
                        const next = [...hours];
                        next[idx] = { ...h, isOpen: e.target.checked };
                        setHours(next);
                      }}
                      className="accent-[#3D2817]"
                    />
                  </td>
                  {(
                    [
                      'openTime',
                      'closeTime',
                      'dineInLastOrder',
                      'pickupLastOrder',
                      'deliveryLastOrder',
                    ] as const
                  ).map((field) => (
                    <td key={field} className="py-2.5 pr-3">
                      <Input
                        type="time"
                        disabled={!h.isOpen}
                        value={h[field]}
                        onChange={(e) => {
                          const next = [...hours];
                          next[idx] = { ...h, [field]: e.target.value };
                          setHours(next);
                        }}
                        className="h-9 text-xs font-mono"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Special Closures & Delivery Zones */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-6 space-y-4 min-w-0">
          <h2 className="font-serif text-xl font-semibold text-[#3D2817]">
            Holiday & Special Closures
          </h2>
          <form onSubmit={addClosure} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <Input
              type="date"
              value={closureDate}
              onChange={(e) => setClosureDate(e.target.value)}
              className="sm:col-span-4"
              required
            />
            <Input
              value={closureReason}
              onChange={(e) => setClosureReason(e.target.value)}
              placeholder="Holiday or maintenance reason"
              className="sm:col-span-6"
              required
            />
            <Button type="submit" size="sm" className="sm:col-span-2 w-full">
              <Plus className="w-4 h-4" /> Add
            </Button>
          </form>
          <div className="divide-y divide-[#E8DDD0]">
            {closures.length === 0 ? (
              <p className="text-xs text-[#82776D] py-3">No special closures scheduled.</p>
            ) : (
              closures.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <span className="font-mono text-xs font-semibold text-[#3D2817]">
                      {c.closureDate}
                    </span>{' '}
                    <span className="text-xs text-[#82776D] break-words">— {c.reason}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeClosure(c.id)}
                    aria-label={`Remove closure ${c.closureDate}`}
                    className="w-9 h-9 flex items-center justify-center rounded-lg text-[#A63A2B] hover:bg-[#A63A2B]/10 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="bg-white border border-[#E8DDD0] rounded-xl p-4 sm:p-6 space-y-4 min-w-0">
          <h2 className="font-serif text-xl font-semibold text-[#3D2817]">
            Valencia City Delivery Zones
          </h2>
          <form onSubmit={addZone} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <Input
              value={zoneBarangay}
              onChange={(e) => setZoneBarangay(e.target.value)}
              placeholder="Barangay name"
              className="sm:col-span-6"
              required
            />
            <Input
              type="number"
              min={0}
              value={zoneFee}
              onChange={(e) => setZoneFee(Number(e.target.value))}
              placeholder="Fee ₱"
              className="sm:col-span-3 font-mono"
              required
            />
            <Button type="submit" size="sm" className="sm:col-span-3 w-full">
              <Plus className="w-4 h-4" /> Save
            </Button>
          </form>
          <div className="divide-y divide-[#E8DDD0]">
            {zones.map((z) => (
              <div key={z.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <span className="font-medium text-[#3D2817]">{z.barangay}</span>
                  <span className="text-xs text-[#82776D] ml-2 font-mono">
                    ₱{z.fee} · ~{z.estimatedMinutes}m
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void removeZone(z.id)}
                  aria-label={`Remove delivery zone ${z.barangay}`}
                  className="w-9 h-9 flex items-center justify-center rounded-lg text-[#A63A2B] hover:bg-[#A63A2B]/10 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
