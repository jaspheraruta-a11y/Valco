import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Coffee, Calendar, Phone, MapPin, ArrowDown } from 'lucide-react';
import { toast } from 'sonner';
import { useStore } from '../../providers/StoreProvider';
import { apiRequest } from '../../lib/api';
import { saveRecentOrder } from '../../lib/recentOrders';
import { findNearestValenciaBarangay } from '../../lib/deliveryFee';
import {
  DeliveryLocationPicker,
  type LatLngPoint,
} from '../../components/map/DeliveryLocationPicker';
import {
  Button,
  FieldLabel,
  Input,
  SafeImage,
  Select,
  Textarea,
} from '../../components/ui/primitives';
import { formatPhp, getTomorrowIsoDate } from '../../lib/utils';

const EVENT_TYPES = [
  'Wedding',
  'Birthday',
  'Corporate Event',
  'Private Party',
  'Special Celebration',
] as const;

const DRINK_SELECTIONS = [
  {
    title: 'Espresso & Signature Lattes',
    items: ['Iced Spanish Latte', 'Salted Caramel Macchiato', 'Americano & Cafe Latte', 'Mocha'],
  },
  {
    title: 'Ceremonial Matcha & Non-Coffee',
    items: ['Iced Uji Matcha Latte', 'Dirty Matcha', 'Belgian Chocolate', 'Strawberry Milk'],
  },
  {
    title: 'Sparkling Fruit Sodas & Refreshers',
    items: ['Green Apple Lychee Soda', 'Passionfruit Citrus Cooler', 'Berry Mint Sparkler'],
  },
];

const CATERING_PACKAGES = [
  {
    name: 'Intimate Gathering (50 Cups)',
    indicativePrice: 5000,
    idealFor: 'Birthdays, bridal showers, office socials',
    inclusions: [
      '50 handcrafted 12oz / 16oz drinks',
      'Choice of 3 signature beverage flavors',
      '2 hours on-site barista & mobile bar cart service',
      'Custom menu stand & disposable cups/straws',
    ],
  },
  {
    name: 'Celebration Bar (100 Cups)',
    indicativePrice: 8800,
    idealFor: 'Weddings, debuts, corporate conferences',
    inclusions: [
      '100 handcrafted coffee, matcha & soda drinks',
      'Choice of 5 signature beverage flavors + boba add-on',
      '3 hours dedicated 2-barista service & full espresso cart',
      'Personalized cup sleeves & styled bar signage',
    ],
  },
  {
    name: 'Grand Reception (150+ Cups)',
    indicativePrice: 12500,
    idealFor: 'Full wedding receptions & large milestones',
    inclusions: [
      '150+ drinks with unlimited flavor mix across menu',
      '4 hours full mobile specialty cafe setup',
      'Oat milk upgrade & hot/iced options included',
      'Coordinated styling with your event theme',
    ],
  },
];

export function DrinkStationPage() {
  const { data } = useStore();
  const settings = data?.settings;
  const startingPrice = settings?.cateringStartingPrice || 5000;

  const [fullName, setFullName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [email, setEmail] = useState('');
  const [eventType, setEventType] = useState<(typeof EVENT_TYPES)[number]>('Wedding');
  const [eventDate, setEventDate] = useState(getTomorrowIsoDate(168));
  const [eventVenue, setEventVenue] = useState('');
  const [venuePin, setVenuePin] = useState<LatLngPoint | null>(null);
  const [resolvingVenue, setResolvingVenue] = useState(false);
  const [estimatedGuests, setEstimatedGuests] = useState(80);
  const [preferredPackage, setPreferredPackage] = useState(CATERING_PACKAGES[1].name);
  const [additionalRequests, setAdditionalRequests] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const pinLat = venuePin?.lat ?? null;
  const pinLng = venuePin?.lng ?? null;

  useEffect(() => {
    if (pinLat === null || pinLng === null) {
      setResolvingVenue(false);
      return;
    }

    let cancelled = false;
    setResolvingVenue(true);

    apiRequest<{
      barangay: string;
      address: string;
      city: string;
    }>(`/api/geocode/reverse?lat=${pinLat}&lng=${pinLng}`)
      .then((res) => {
        if (cancelled) return;
        const resolved = res.address?.trim() || `${res.barangay}, ${res.city || 'Valencia City, Bukidnon'}`;
        if (resolved) setEventVenue(resolved);
      })
      .catch(() => {
        if (cancelled) return;
        const fallbackBrgy = findNearestValenciaBarangay({ lat: pinLat, lng: pinLng });
        setEventVenue(`${fallbackBrgy}, Valencia City, Bukidnon`);
      })
      .finally(() => {
        if (!cancelled) setResolvingVenue(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pinLat, pinLng]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        inquiry: { referenceCode: string };
        trackingToken?: string;
      }>('/api/event-inquiries', {
        method: 'POST',
        body: {
          fullName,
          contactNumber,
          email,
          eventType,
          eventDate,
          eventVenue,
          venueLatitude: venuePin?.lat ?? null,
          venueLongitude: venuePin?.lng ?? null,
          estimatedGuests,
          preferredPackage,
          additionalRequests,
        },
      });
      setSubmittedRef(res.inquiry.referenceCode);
      setVenuePin(null);
      saveRecentOrder({
        referenceCode: res.inquiry.referenceCode,
        recordType: 'event_inquiry',
        label: `${eventType} catering`,
        trackingToken: res.trackingToken,
      });
      toast.success('Quotation request submitted! Our events team will reach out shortly.');
    } catch (err: any) {
      toast.error(err.message || 'Unable to submit catering inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pb-12">
      {/* 1. Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-14 lg:pt-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#C98A3E]">
              VALCO Drink Station · Event Catering · Starting at {formatPhp(startingPrice)}
            </p>
            <h1 className="font-serif text-fluid-hero font-semibold text-[#3D2817] mt-2">
              Bring the Cafe Experience to Your Celebration.
            </h1>
            <p className="mt-4 text-sm sm:text-lg text-[#30251D]/80 leading-relaxed">
              Make your special occasions more memorable with our mobile coffee and refreshing drink
              station. Freshly pulled espresso, ceremonial matcha, and sparkling coolers crafted
              live for your guests.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                onClick={() =>
                  document.getElementById('quote-form')?.scrollIntoView({ behavior: 'smooth' })
                }
              >
                <span>Request a Quote</span>
                <ArrowDown className="w-4 h-4" />
              </Button>
              <span className="text-sm font-mono font-semibold text-[#3D2817] tabular-nums">
                Packages from {formatPhp(startingPrice)}
              </span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="aspect-[16/10] lg:h-full rounded-2xl overflow-hidden border border-[#E8DDD0] bg-[#EFE7DC]">
              <SafeImage
                src="/src/assets/images/catering_drink_station_1796299327693.jpg"
                alt="VALCO Drink Station mobile specialty coffee and matcha cart at a garden celebration"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. About the Drink Station & Event Types */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-[#E8DDD0]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-[#C98A3E]">About the Service</p>
            <h2 className="font-serif text-fluid-section font-semibold text-[#3D2817] mt-1">
              Crafted Live at Your Venue
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#30251D]/80 leading-relaxed">
              Our self-contained mobile espresso bar arrives fully stocked with commercial espresso
              gear, fresh dairy and oat milk, Japanese matcha, syrups, and experienced VALCO
              baristas—so you can host effortlessly.
            </p>
          </div>
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            {EVENT_TYPES.map((type, idx) => (
              <div
                key={type}
                className="bg-white border border-[#E8DDD0] rounded-xl p-3.5 sm:p-4"
              >
                <span className="font-mono text-xs text-[#C98A3E]">0{idx + 1}</span>
                <h3 className="font-serif text-base sm:text-lg font-semibold text-[#3D2817] mt-1">
                  {type}
                </h3>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Available Drink Selections */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-[#E8DDD0]">
        <div className="mb-8">
          <p className="text-xs font-medium text-[#C98A3E]">Customizable Bar Menu</p>
          <h2 className="font-serif text-3xl font-semibold text-[#3D2817] mt-1">
            Available Drink Selections
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {DRINK_SELECTIONS.map((group) => (
            <div
              key={group.title}
              className="bg-white border border-[#E8DDD0] rounded-2xl p-6 space-y-3"
            >
              <Coffee className="w-5 h-5 text-[#C98A3E]" />
              <h3 className="font-serif text-xl font-semibold text-[#3D2817]">{group.title}</h3>
              <ul className="space-y-2 text-sm text-[#30251D]/85">
                {group.items.map((item) => (
                  <li key={item}>· {item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Event Showcase Gallery */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-[#E8DDD0]">
        <h2 className="font-serif text-3xl font-semibold text-[#3D2817] mb-6">
          Moments from Our Bar
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="aspect-[4/3] rounded-xl overflow-hidden border border-[#E8DDD0]">
            <SafeImage
              src="/src/assets/images/catering_drink_station_1796299327693.jpg"
              alt="Garden wedding coffee cart setup"
              className="w-full h-full"
            />
          </div>
          <div className="aspect-[4/3] rounded-xl overflow-hidden border border-[#E8DDD0]">
            <SafeImage
              src="/src/assets/images/drink_signature_coffee_matcha_1796299325729.jpg"
              alt="Signature iced matcha, Spanish latte, and mango boba"
              className="w-full h-full"
            />
          </div>
          <div className="aspect-[4/3] rounded-xl overflow-hidden border border-[#E8DDD0]">
            <SafeImage
              src="/src/assets/images/hero_valco_cafe_1796299324697.jpg"
              alt="Warm specialty cafe hospitality"
              className="w-full h-full"
            />
          </div>
        </div>
      </section>

      {/* 5. Indicative Package Information */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-[#E8DDD0]">
        <div className="mb-8">
          <p className="text-xs font-medium text-[#C98A3E]">
            Indicative Packages · Customizable to Guest Count
          </p>
          <h2 className="font-serif text-3xl font-semibold text-[#3D2817] mt-1">
            Catering Packages
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {CATERING_PACKAGES.map((pkg) => (
            <div
              key={pkg.name}
              className="bg-white border border-[#E8DDD0] rounded-2xl p-6 flex flex-col"
            >
              <p className="text-xs text-[#82776D]">{pkg.idealFor}</p>
              <h3 className="font-serif text-xl font-semibold text-[#3D2817] mt-1">{pkg.name}</h3>
              <p className="font-mono text-2xl font-bold text-[#3D2817] mt-3 tabular-nums">
                {formatPhp(pkg.indicativePrice)}
                <span className="text-xs font-sans font-normal text-[#82776D]"> indicative</span>
              </p>
              <ul className="mt-5 pt-5 border-t border-[#E8DDD0] space-y-2 text-sm text-[#30251D]/85 flex-1">
                {pkg.inclusions.map((inc) => (
                  <li key={inc}>· {inc}</li>
                ))}
              </ul>
              <Button
                variant="outline"
                className="mt-6 w-full"
                onClick={() => {
                  setPreferredPackage(pkg.name);
                  document.getElementById('quote-form')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                Select This Package
              </Button>
            </div>
          ))}
        </div>
      </section>

      {/* 6. How Booking Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-[#E8DDD0]">
        <h2 className="font-serif text-3xl font-semibold text-[#3D2817] mb-8">
          How Booking Works
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[
            {
              step: '01',
              title: 'Submit an Inquiry',
              desc: 'Share your event date, venue, estimated guest count, and preferred drinks.',
            },
            {
              step: '02',
              title: 'Receive Tailored Quote',
              desc: 'Our coordinator verifies calendar availability and sends a customized quotation.',
            },
            {
              step: '03',
              title: 'Lock Your Event Date',
              desc: 'Event dates are officially confirmed once the quotation and deposit are approved.',
            },
            {
              step: '04',
              title: 'We Serve Your Guests',
              desc: 'Our mobile cafe bar arrives early to set up and craft fresh drinks live.',
            },
          ].map((item) => (
            <div key={item.step} className="space-y-2">
              <span className="font-mono text-sm font-semibold text-[#C98A3E]">{item.step}</span>
              <h3 className="font-serif text-lg font-semibold text-[#3D2817]">{item.title}</h3>
              <p className="text-sm text-[#82776D] leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 7 & 8. Request a Quote Form + Contact Info */}
      <section
        id="quote-form"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-t border-[#E8DDD0]"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-xs font-medium text-[#C98A3E]">Quotation Request</p>
            <h2 className="font-serif text-fluid-section font-semibold text-[#3D2817]">
              Request a VALCO Drink Station Quote
            </h2>
            <p className="text-sm text-[#30251D]/80 leading-relaxed">
              Submitting this form registers your inquiry with our events team and does not
              automatically confirm a booking. We will contact you with availability and a formal
              quotation.
            </p>
            <div className="pt-4 border-t border-[#E8DDD0] space-y-3 text-sm text-[#30251D]">
              <div className="flex items-start gap-2.5">
                <Phone className="w-4 h-4 text-[#C98A3E] mt-0.5 shrink-0" />
                <span>{settings?.phoneNumber || '+63 917 000 0000'}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#C98A3E] mt-0.5 shrink-0" />
                <span>Serving {settings?.city || 'Valencia City, Bukidnon'} & nearby areas</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E8DDD0] rounded-2xl p-4 sm:p-8 min-w-0">
            {submittedRef ? (
              <div className="py-8 text-center space-y-4">
                <CheckCircle2 className="w-10 h-10 text-[#5B7A43] mx-auto" />
                <h3 className="font-serif text-2xl font-semibold text-[#3D2817]">
                  Quotation Inquiry Submitted
                </h3>
                <p className="text-sm text-[#82776D] max-w-md mx-auto">
                  Inquiry Reference:{' '}
                  <strong className="font-mono text-[#3D2817]">{submittedRef}</strong>. Our events
                  coordinator has been notified and will reach out to confirm date availability and
                  send your quotation.
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-1">
                  <Link to={`/track/${submittedRef}`}>
                    <Button>Track Inquiry Status</Button>
                  </Link>
                  <Button variant="outline" onClick={() => setSubmittedRef(null)}>
                    Send Another Inquiry
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel required htmlFor="cat-name">
                      Full Name
                    </FieldLabel>
                    <Input
                      id="cat-name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel required htmlFor="cat-phone">
                      Contact Number
                    </FieldLabel>
                    <Input
                      id="cat-phone"
                      type="tel"
                      value={contactNumber}
                      onChange={(e) => setContactNumber(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel htmlFor="cat-email">Email Address (optional)</FieldLabel>
                    <Input
                      id="cat-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div>
                    <FieldLabel required htmlFor="cat-type">
                      Event Type
                    </FieldLabel>
                    <Select
                      id="cat-type"
                      value={eventType}
                      onChange={(e) => setEventType(e.target.value as any)}
                      required
                    >
                      {EVENT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel required htmlFor="cat-date">
                      Event Date
                    </FieldLabel>
                    <Input
                      id="cat-date"
                      type="date"
                      min={getTomorrowIsoDate(48)}
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel required htmlFor="cat-guests">
                      Estimated Number of Guests
                    </FieldLabel>
                    <Input
                      id="cat-guests"
                      type="number"
                      min={15}
                      max={2000}
                      value={estimatedGuests}
                      onChange={(e) => setEstimatedGuests(Number(e.target.value) || 15)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label htmlFor="cat-venue" className="text-xs font-medium text-[#3D2817]">
                        Event Venue / Location <span className="text-[#A63A2B]">*</span>
                      </label>
                      {resolvingVenue && (
                        <span className="text-[11px] text-[#C98A3E] font-medium">
                          Detecting address from pin…
                        </span>
                      )}
                    </div>
                    <Input
                      id="cat-venue"
                      value={eventVenue}
                      onChange={(e) => setEventVenue(e.target.value)}
                      placeholder="Hotel, garden venue, residence, or tap map below"
                      required
                    />
                  </div>

                  <div className="rounded-xl border border-[#E8DDD0] bg-[#FAF6F0]/60 p-3 sm:p-4 space-y-2">
                    <p className="text-xs font-semibold text-[#3D2817]">
                      Pinpoint Event Venue on Map (Optional)
                    </p>
                    <DeliveryLocationPicker
                      value={venuePin}
                      onChange={setVenuePin}
                      showRouteFromStore
                      heightClass="h-56 sm:h-64"
                      promptText="Tap the map or drag the pin to mark your exact event venue. The location field auto-fills from your pin."
                      routeLabel="VALCO Cafe → Event Venue"
                    />
                  </div>
                </div>

                <div>
                  <FieldLabel required htmlFor="cat-pkg">
                    Preferred Package
                  </FieldLabel>
                  <Select
                    id="cat-pkg"
                    value={preferredPackage}
                    onChange={(e) => setPreferredPackage(e.target.value)}
                    required
                  >
                    {CATERING_PACKAGES.map((pkg) => (
                      <option key={pkg.name} value={pkg.name}>
                        {pkg.name} — {formatPhp(pkg.indicativePrice)}
                      </option>
                    ))}
                    <option value="Custom Package">Custom Package (Specify below)</option>
                  </Select>
                </div>

                <div>
                  <FieldLabel htmlFor="cat-notes">Additional Requests</FieldLabel>
                  <Textarea
                    id="cat-notes"
                    rows={3}
                    value={additionalRequests}
                    onChange={(e) => setAdditionalRequests(e.target.value)}
                    placeholder="Preferred drink flavors, theme colors, event start time…"
                  />
                </div>

                <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                  <Calendar className="w-4 h-4" />
                  <span>{submitting ? 'Submitting Quote Request…' : 'Request Quotation'}</span>
                </Button>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
