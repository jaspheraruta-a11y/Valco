import { getSupabaseAdmin } from './server.ts';

const IMAGES = {
  hero: '/src/assets/images/hero_valco_cafe_1796299324697.jpg',
  katsu: '/src/assets/images/dish_chicken_katsu_1796299324732.jpg',
  pastaRamyun: '/src/assets/images/dish_pasta_ramyun_1796299324598.jpg',
  drinks: '/src/assets/images/drink_signature_coffee_matcha_1796299325729.jpg',
  platters: '/src/assets/images/platter_feast_spread_1796299327188.jpg',
};

let seedPromise: Promise<void> | null = null;
let seeded = false;

export async function ensureSupabaseSeeded(): Promise<void> {
  if (seeded) return;
  if (seedPromise) return seedPromise;

  seedPromise = runSeed()
    .then(() => {
      seeded = true;
    })
    .catch((err) => {
      seedPromise = null;
      throw err;
    });

  return seedPromise;
}

async function runSeed(): Promise<void> {
  const supabase = getSupabaseAdmin();

  // 1. Store settings singleton
  const { count: settingsCount, error: settingsErr } = await supabase
    .from('store_settings')
    .select('*', { count: 'exact', head: true });
  if (settingsErr) throw settingsErr;

  if ((settingsCount ?? 0) === 0) {
    await supabase.from('store_settings').upsert(
      {
        id: 1,
        cafe_name: 'VALCO Cafe',
        tagline: 'Good Food. Great Coffee. Better Moments.',
        phone_number: '+63 917 000 0000 (Placeholder — Update in Admin)',
        address: 'Poblacion, Valencia City, Bukidnon (Placeholder Address)',
        city: 'Valencia City, Bukidnon',
        facebook_url: 'https://facebook.com/valcocafe',
        instagram_url: 'https://instagram.com/valcocafe',
        timezone: 'Asia/Manila',
        is_temporarily_closed: false,
        temporary_closure_message: '',
        is_online_ordering_paused: false,
        pause_message: 'Online ordering is temporarily paused due to high in-store volume.',
        is_delivery_enabled: true,
        default_delivery_fee: 50,
        estimated_prep_minutes: 20,
        platter_lead_time_hours: 24,
        platter_downpayment_percent: 50,
        payment_qr_url: '',
        payment_account_name: 'VALCO Cafe Official (Placeholder)',
        payment_account_number: '0917-000-0000 (GCash / Maya / QRPh)',
        catering_starting_price: 5000,
      },
      { onConflict: 'id' },
    );
  }

  // 2. Operating hours (Sunday–Thursday 9–9, Friday 9–5, Saturday 6–10)
  const { count: hoursCount } = await supabase
    .from('store_hours')
    .select('*', { count: 'exact', head: true });

  if ((hoursCount ?? 0) === 0) {
    await supabase.from('store_hours').upsert(
      [
        { day_of_week: 0, day_name: 'Sunday', is_open: true, open_time: '09:00', close_time: '21:00', dine_in_last_order: '20:30', pickup_last_order: '20:30', delivery_last_order: '20:00' },
        { day_of_week: 1, day_name: 'Monday', is_open: true, open_time: '09:00', close_time: '21:00', dine_in_last_order: '20:30', pickup_last_order: '20:30', delivery_last_order: '20:00' },
        { day_of_week: 2, day_name: 'Tuesday', is_open: true, open_time: '09:00', close_time: '21:00', dine_in_last_order: '20:30', pickup_last_order: '20:30', delivery_last_order: '20:00' },
        { day_of_week: 3, day_name: 'Wednesday', is_open: true, open_time: '09:00', close_time: '21:00', dine_in_last_order: '20:30', pickup_last_order: '20:30', delivery_last_order: '20:00' },
        { day_of_week: 4, day_name: 'Thursday', is_open: true, open_time: '09:00', close_time: '21:00', dine_in_last_order: '20:30', pickup_last_order: '20:30', delivery_last_order: '20:00' },
        { day_of_week: 5, day_name: 'Friday', is_open: true, open_time: '09:00', close_time: '17:00', dine_in_last_order: '16:30', pickup_last_order: '16:30', delivery_last_order: '16:00' },
        { day_of_week: 6, day_name: 'Saturday', is_open: true, open_time: '18:00', close_time: '22:00', dine_in_last_order: '21:30', pickup_last_order: '21:30', delivery_last_order: '21:00' },
      ],
      { onConflict: 'day_of_week' },
    );
  }

  // 3. Valencia City delivery zones
  const { count: zoneCount } = await supabase
    .from('delivery_zones')
    .select('*', { count: 'exact', head: true });

  if ((zoneCount ?? 0) === 0) {
    await supabase.from('delivery_zones').upsert(
      [
        { barangay: 'Poblacion (Valencia City Proper)', fee: 45, min_order_amount: 150, estimated_minutes: 25 },
        { barangay: 'Bagontaas', fee: 60, min_order_amount: 200, estimated_minutes: 35 },
        { barangay: 'Lumbo', fee: 65, min_order_amount: 200, estimated_minutes: 35 },
        { barangay: 'Batangan', fee: 55, min_order_amount: 150, estimated_minutes: 30 },
        { barangay: 'Mailag', fee: 75, min_order_amount: 250, estimated_minutes: 40 },
        { barangay: 'Sugod', fee: 65, min_order_amount: 200, estimated_minutes: 35 },
        { barangay: 'Other Valencia City Barangay', fee: 85, min_order_amount: 250, estimated_minutes: 45 },
      ],
      { onConflict: 'barangay' },
    );
  }

  // 4. Categories, Products, and Modifiers
  const { count: catCount } = await supabase
    .from('categories')
    .select('*', { count: 'exact', head: true });

  if ((catCount ?? 0) > 0) return;

  const { data: insertedCats, error: catErr } = await supabase
    .from('categories')
    .insert([
      { name: 'Best Sellers & Comfort Combos', slug: 'best-sellers', description: 'House-favorite comfort plates and signature pairings.', section_type: 'menu', display_order: 1 },
      { name: 'Rice Meals', slug: 'rice-meals', description: 'Hearty rice bowls starting from ₱159 (indicative menu).', section_type: 'menu', display_order: 2 },
      { name: 'Pasta & Ramyun', slug: 'pasta-ramyun', description: 'Creamy cafe pastas and comforting Korean ramyun bowls.', section_type: 'menu', display_order: 3 },
      { name: 'Snacks, Fries & Salads', slug: 'snacks-salads', description: 'Crisp shareables and fresh cafe greens.', section_type: 'menu', display_order: 4 },
      { name: 'Coffee & Espresso', slug: 'coffee-espresso', description: 'Freshly pulled espresso classics, served hot or iced.', section_type: 'menu', display_order: 5 },
      { name: 'Matcha, Boba & Smoothies', slug: 'matcha-smoothies', description: 'Ceremonial matcha, chewy boba, and fruit smoothies from ₱139.', section_type: 'menu', display_order: 6 },
      { name: 'Fruit Sodas', slug: 'fruit-sodas', description: 'Sparkling house-crafted fruit refreshers.', section_type: 'menu', display_order: 7 },
      { name: 'Vegetarian Picks', slug: 'vegetarian-picks', description: 'Wholesome meat-free comfort bowls and plates.', section_type: 'menu', display_order: 8 },
      { name: 'Group Meals', slug: 'group-meals', description: 'Shared dining bundles designed for tables of 4 to 8+ guests.', section_type: 'menu', display_order: 9 },
      { name: 'Chicken Platters', slug: 'platter-chicken', description: 'Crowd-pleasing glazed and crispy chicken trays (8–10 pax).', section_type: 'party_platter', display_order: 10 },
      { name: 'Beef Platters', slug: 'platter-beef', description: 'Slow-simmered savory Filipino beef platters (8–10 pax).', section_type: 'party_platter', display_order: 11 },
      { name: 'Noodle Platters', slug: 'platter-noodles', description: 'Celebratory stir-fried noodles and baked pasta trays (8–10 pax).', section_type: 'party_platter', display_order: 12 },
      { name: 'Vegetable Platters', slug: 'platter-vegetable', description: 'Vibrant sautéed seasonal vegetable trays (8–10 pax).', section_type: 'party_platter', display_order: 13 },
      { name: 'Vegetarian Platters', slug: 'platter-vegetarian', description: 'Dedicated meat-free celebration trays (8–10 pax).', section_type: 'party_platter', display_order: 14 },
    ])
    .select();

  if (catErr || !insertedCats) throw catErr || new Error('Failed to seed categories');
  const catId = (slug: string) => insertedCats.find((c) => c.slug === slug)!.id;

  const { data: insertedProducts, error: prodErr } = await supabase
    .from('products')
    .insert([
      {
        category_id: catId('rice-meals'),
        name: 'Crispy Chicken Katsu Bowl',
        slug: 'crispy-chicken-katsu-bowl',
        description: 'Golden panko-crusted chicken cutlet over steamed rice with shredded cabbage slaw and your choice of house glaze.',
        price: 169,
        image_url: IMAGES.katsu,
        product_type: 'menu',
        is_best_seller: true,
        is_vegetarian: false,
        display_order: 1,
      },
      {
        category_id: catId('rice-meals'),
        name: 'Bistek Tagalog Rice Bowl',
        slug: 'bistek-tagalog-rice-bowl',
        description: 'Tender marinated beef slices braised in calamansi-soy reduction, topped with caramelized onion rings and garlic rice.',
        price: 189,
        image_url: IMAGES.hero,
        product_type: 'menu',
        is_best_seller: true,
        is_vegetarian: false,
        display_order: 2,
      },
      {
        category_id: catId('rice-meals'),
        name: 'Sweet Soy Chicken Teriyaki',
        slug: 'sweet-soy-chicken-teriyaki',
        description: 'Pan-seared chicken thigh glazed in savory-sweet teriyaki sauce with toasted sesame seeds and buttered greens.',
        price: 159,
        image_url: IMAGES.katsu,
        product_type: 'menu',
        is_best_seller: false,
        is_vegetarian: false,
        display_order: 3,
      },
      {
        category_id: catId('pasta-ramyun'),
        name: 'Creamy Truffle Bacon Carbonara',
        slug: 'creamy-truffle-bacon-carbonara',
        description: 'Al dente spaghetti tossed in velvety parmesan cream sauce with crisp smoked bacon and aromatic truffle oil.',
        price: 185,
        image_url: IMAGES.pastaRamyun,
        product_type: 'menu',
        is_best_seller: true,
        is_vegetarian: false,
        display_order: 4,
      },
      {
        category_id: catId('pasta-ramyun'),
        name: 'Seoul Cheese Ramyun Bowl',
        slug: 'seoul-cheese-ramyun-bowl',
        description: 'Rich spicy Korean broth with chewy noodles, melted cheddar blanket, soft-boiled egg, and fresh scallions.',
        price: 165,
        image_url: IMAGES.pastaRamyun,
        product_type: 'menu',
        is_best_seller: true,
        is_vegetarian: false,
        display_order: 5,
      },
      {
        category_id: catId('snacks-salads'),
        name: 'Garlic Parmesan Skin-On Fries',
        slug: 'garlic-parmesan-fries',
        description: 'Double-fried golden potatoes tossed in roasted garlic butter, aged parmesan, and parsley with house dip.',
        price: 125,
        image_url: IMAGES.hero,
        product_type: 'menu',
        is_best_seller: false,
        is_vegetarian: true,
        display_order: 6,
      },
      {
        category_id: catId('snacks-salads'),
        name: 'Warm Sesame Crunch Salad',
        slug: 'warm-sesame-crunch-salad',
        description: 'Crisp local greens, sweet corn, cucumber ribbons, cherry tomatoes, and roasted sesame vinaigrette.',
        price: 145,
        image_url: IMAGES.hero,
        product_type: 'menu',
        is_best_seller: false,
        is_vegetarian: true,
        display_order: 7,
      },
      {
        category_id: catId('coffee-espresso'),
        name: 'VALCO Spanish Latte',
        slug: 'valco-spanish-latte',
        description: 'Double-shot house espresso poured over silky sweetened condensed milk and chilled creamy milk.',
        price: 145,
        image_url: IMAGES.drinks,
        product_type: 'menu',
        is_best_seller: true,
        is_vegetarian: true,
        is_combo_upsell: true,
        display_order: 8,
      },
      {
        category_id: catId('coffee-espresso'),
        name: 'Salted Caramel Macchiato',
        slug: 'salted-caramel-macchiato',
        description: 'Rich espresso layered with steamed milk, vanilla bean syrup, and warm house-made salted caramel drizzle.',
        price: 155,
        image_url: IMAGES.drinks,
        product_type: 'menu',
        is_best_seller: false,
        is_vegetarian: true,
        display_order: 9,
      },
      {
        category_id: catId('matcha-smoothies'),
        name: 'Iced Ceremonial Matcha Latte',
        slug: 'iced-ceremonial-matcha-latte',
        description: 'Stone-ground Japanese Uji matcha hand-whisked to a smooth microfoam over fresh cold milk.',
        price: 155,
        image_url: IMAGES.drinks,
        product_type: 'menu',
        is_best_seller: true,
        is_vegetarian: true,
        is_combo_upsell: true,
        display_order: 10,
      },
      {
        category_id: catId('matcha-smoothies'),
        name: 'Golden Mango Boba Smoothie',
        slug: 'golden-mango-boba-smoothie',
        description: 'Blended ripe Philippine mangoes finished with cream swirl and optional chewy brown sugar boba pearls.',
        price: 139,
        image_url: IMAGES.drinks,
        product_type: 'menu',
        is_best_seller: true,
        is_vegetarian: true,
        is_combo_upsell: true,
        display_order: 11,
      },
      {
        category_id: catId('fruit-sodas'),
        name: 'Sparkling Green Apple Lychee Soda',
        slug: 'sparkling-green-apple-lychee-soda',
        description: 'Crisp sparkling soda infused with green apple purée, chilled lychee syrup, and fresh mint.',
        price: 115,
        image_url: IMAGES.drinks,
        product_type: 'menu',
        is_best_seller: false,
        is_vegetarian: true,
        is_combo_upsell: true,
        display_order: 12,
      },
      {
        category_id: catId('vegetarian-picks'),
        name: 'Crispy Tofu Teriyaki Rice Bowl',
        slug: 'crispy-tofu-teriyaki-rice-bowl',
        description: 'Golden-seared organic tofu glazed in ginger-teriyaki sauce over steamed rice with sautéed bok choy.',
        price: 159,
        image_url: IMAGES.katsu,
        product_type: 'menu',
        is_best_seller: false,
        is_vegetarian: true,
        display_order: 13,
      },
      {
        category_id: catId('vegetarian-picks'),
        name: 'Creamy Wild Mushroom Pesto Pasta',
        slug: 'creamy-mushroom-pesto-pasta',
        description: 'Sautéed shiitake and button mushrooms folded into house basil pesto cream and linguine.',
        price: 175,
        image_url: IMAGES.pastaRamyun,
        product_type: 'menu',
        is_best_seller: false,
        is_vegetarian: true,
        display_order: 14,
      },
      {
        category_id: catId('group-meals'),
        name: 'Barkada Comfort Feast (4–5 Pax)',
        slug: 'barkada-comfort-feast',
        description: 'Skip the wait with our ready-to-share table spread built for study groups, coworkers, and catch-ups.',
        price: 899,
        image_url: IMAGES.hero,
        product_type: 'group_meal',
        serving_size: 'Good for 4–5 guests',
        included_items: [
          '4 Chicken Katsu or Teriyaki Rice Bowls',
          '1 Sharing Creamy Truffle Carbonara',
          '1 Large Garlic Parmesan Fries',
          '4 Iced Fruit Sodas or Brewed Iced Tea',
        ],
        is_best_seller: true,
        is_vegetarian: false,
        display_order: 15,
      },
      {
        category_id: catId('group-meals'),
        name: 'Long Table Family Bundle (6–8 Pax)',
        slug: 'long-table-family-bundle',
        description: 'Generous multi-course spread tailored for our Long Table dining experience — order ahead so everything hits the table warm.',
        price: 1599,
        image_url: IMAGES.platters,
        product_type: 'group_meal',
        serving_size: 'Good for 6–8 guests',
        included_items: [
          '1 Bistek Tagalog Sharing Dish',
          '1 Glazed Chicken Katsu Sharing Tray',
          '2 Sharing Pasta or Ramyun Bowls',
          '6 Steamed Rice & 2 Large Fries',
          '6 Choice of Signature Smoothies or Iced Coffee',
        ],
        is_best_seller: true,
        is_vegetarian: false,
        display_order: 16,
      },
      {
        category_id: catId('group-meals'),
        name: 'Garden Vegetarian Table Set (4–5 Pax)',
        slug: 'garden-vegetarian-table-set',
        description: 'A wholesome plant-forward group spread featuring tofu bowls, mushroom pesto, and crisp salads.',
        price: 849,
        image_url: IMAGES.pastaRamyun,
        product_type: 'group_meal',
        serving_size: 'Good for 4–5 guests',
        included_items: [
          '4 Crispy Tofu Teriyaki Rice Bowls',
          '1 Sharing Creamy Mushroom Pesto Pasta',
          '1 Warm Sesame Crunch Salad',
          '4 Iced Matcha or Fruit Sodas',
        ],
        is_best_seller: false,
        is_vegetarian: true,
        display_order: 17,
      },
      {
        category_id: catId('platter-chicken'),
        name: 'Honey Butter & Garlic Parmesan Chicken Platter',
        slug: 'platter-chicken-duo',
        description: 'Double-crispy boneless chicken cuts coated in your choice of Honey Butter, Garlic Parmesan, or Teriyaki glaze.',
        price: 680,
        image_url: IMAGES.platters,
        product_type: 'party_platter',
        serving_size: '8–10 persons',
        included_items: ['Half Honey Butter & Half Garlic Parmesan', 'House aioli dipping cups'],
        is_best_seller: true,
        is_vegetarian: false,
        display_order: 18,
      },
      {
        category_id: catId('platter-beef'),
        name: 'Bistek Tagalog Celebration Platter',
        slug: 'platter-bistek-tagalog',
        description: 'Slow-braised beef sirloin in bright calamansi-soy marinade crowned with sweet caramelized onion rings.',
        price: 890,
        image_url: IMAGES.platters,
        product_type: 'party_platter',
        serving_size: '8–10 persons',
        included_items: ['Slow-braised beef sirloin tray', 'Extra caramelized onions & calamansi'],
        is_best_seller: true,
        is_vegetarian: false,
        display_order: 19,
      },
      {
        category_id: catId('platter-noodles'),
        name: 'Special Pancit Canton Guisado Tray',
        slug: 'platter-pancit-canton',
        description: 'Savory wok-tossed canton noodles loaded with tender chicken strips, crisp vegetables, and fresh calamansi.',
        price: 550,
        image_url: IMAGES.platters,
        product_type: 'party_platter',
        serving_size: '8–10 persons',
        included_items: ['Full celebration noodle tray', 'Fresh calamansi halves'],
        is_best_seller: true,
        is_vegetarian: false,
        display_order: 20,
      },
      {
        category_id: catId('platter-noodles'),
        name: 'Creamy Baked Truffle Carbonara Tray',
        slug: 'platter-baked-carbonara',
        description: 'Rich baked spaghetti coated in parmesan cream, crisp bacon crumble, and toasted garlic bread.',
        price: 720,
        image_url: IMAGES.pastaRamyun,
        product_type: 'party_platter',
        serving_size: '8–10 persons',
        included_items: ['Full pasta tray', '10 slices toasted garlic bread'],
        is_best_seller: false,
        is_vegetarian: false,
        display_order: 21,
      },
      {
        category_id: catId('platter-vegetable'),
        name: 'Buttered Chopsuey Harvest Platter',
        slug: 'platter-chopsuey',
        description: 'Crisp snow peas, young corn, carrots, broccoli, and quail eggs tossed in a savory garlic glaze.',
        price: 490,
        image_url: IMAGES.platters,
        product_type: 'party_platter',
        serving_size: '8–10 persons',
        included_items: ['Assorted market vegetables & quail eggs'],
        is_best_seller: false,
        is_vegetarian: false,
        display_order: 22,
      },
      {
        category_id: catId('platter-vegetarian'),
        name: 'Vegetarian Teriyaki Tofu & Greens Platter',
        slug: 'platter-vegetarian-tofu',
        description: 'Crispy sesame-glazed tofu cubes tossed with sautéed bok choy, bell peppers, and shiitake mushrooms.',
        price: 480,
        image_url: IMAGES.katsu,
        product_type: 'party_platter',
        serving_size: '8–10 persons',
        included_items: ['100% meat-free celebratory tray', 'Sesame ginger dip'],
        is_best_seller: false,
        is_vegetarian: true,
        display_order: 23,
      },
    ])
    .select();

  if (prodErr || !insertedProducts) throw prodErr || new Error('Failed to seed products');
  const prodBySlug = (slug: string) => insertedProducts.find((p) => p.slug === slug)!;

  // Seed Chicken Katsu modifiers
  const katsu = prodBySlug('crispy-chicken-katsu-bowl');
  const { data: katsuMods } = await supabase
    .from('product_modifiers')
    .insert([
      { product_id: katsu.id, name: 'Flavor Selection', selection_type: 'single', is_required: true, display_order: 1 },
      { product_id: katsu.id, name: 'Meal Add-ons', selection_type: 'multiple', is_required: false, display_order: 2 },
    ])
    .select();

  if (katsuMods && katsuMods.length === 2) {
    await supabase.from('modifier_options').insert([
      { modifier_id: katsuMods[0].id, name: 'Teriyaki Glaze', price_delta: 0, is_default: true, display_order: 1 },
      { modifier_id: katsuMods[0].id, name: 'Garlic Parmesan', price_delta: 15, is_default: false, display_order: 2 },
      { modifier_id: katsuMods[0].id, name: 'Honey Butter', price_delta: 15, is_default: false, display_order: 3 },
      { modifier_id: katsuMods[1].id, name: 'Extra Steamed Rice', price_delta: 30, is_default: false, display_order: 1 },
      { modifier_id: katsuMods[1].id, name: 'Soft-Boiled Egg', price_delta: 25, is_default: false, display_order: 2 },
      { modifier_id: katsuMods[1].id, name: 'Extra Cabbage Slaw', price_delta: 20, is_default: false, display_order: 3 },
    ]);
  }

  // Seed Rice & Pasta add-ons
  for (const slug of ['bistek-tagalog-rice-bowl', 'sweet-soy-chicken-teriyaki', 'crispy-tofu-teriyaki-rice-bowl']) {
    const p = prodBySlug(slug);
    const { data: m } = await supabase
      .from('product_modifiers')
      .insert({ product_id: p.id, name: 'Meal Add-ons', selection_type: 'multiple', is_required: false, display_order: 1 })
      .select()
      .single();
    if (m) {
      await supabase.from('modifier_options').insert([
        { modifier_id: m.id, name: 'Extra Garlic Rice', price_delta: 35, is_default: false, display_order: 1 },
        { modifier_id: m.id, name: 'Fried Egg', price_delta: 20, is_default: false, display_order: 2 },
        { modifier_id: m.id, name: 'Side Salad', price_delta: 45, is_default: false, display_order: 3 },
      ]);
    }
  }

  for (const slug of ['creamy-truffle-bacon-carbonara', 'seoul-cheese-ramyun-bowl', 'creamy-mushroom-pesto-pasta']) {
    const p = prodBySlug(slug);
    const { data: m } = await supabase
      .from('product_modifiers')
      .insert({ product_id: p.id, name: 'Toppings & Sides', selection_type: 'multiple', is_required: false, display_order: 1 })
      .select()
      .single();
    if (m) {
      await supabase.from('modifier_options').insert([
        { modifier_id: m.id, name: 'Extra Cheese', price_delta: 30, is_default: false, display_order: 1 },
        { modifier_id: m.id, name: 'Garlic Bread (2 pcs)', price_delta: 35, is_default: false, display_order: 2 },
        { modifier_id: m.id, name: 'Soft-Boiled Egg', price_delta: 25, is_default: false, display_order: 3 },
      ]);
    }
  }

  // Seed Drink modifiers
  for (const slug of ['valco-spanish-latte', 'salted-caramel-macchiato', 'iced-ceremonial-matcha-latte']) {
    const p = prodBySlug(slug);
    const { data: mods } = await supabase
      .from('product_modifiers')
      .insert([
        { product_id: p.id, name: 'Temperature', selection_type: 'single', is_required: true, display_order: 1 },
        { product_id: p.id, name: 'Cup Size', selection_type: 'single', is_required: true, display_order: 2 },
        { product_id: p.id, name: 'Sweetness Level', selection_type: 'single', is_required: true, display_order: 3 },
        { product_id: p.id, name: 'Drink Add-ons', selection_type: 'multiple', is_required: false, display_order: 4 },
      ])
      .select();

    if (mods && mods.length === 4) {
      await supabase.from('modifier_options').insert([
        { modifier_id: mods[0].id, name: 'Iced', price_delta: 0, is_default: true, display_order: 1 },
        { modifier_id: mods[0].id, name: 'Hot', price_delta: 0, is_default: false, display_order: 2 },
        { modifier_id: mods[1].id, name: 'Regular (16oz)', price_delta: 0, is_default: true, display_order: 1 },
        { modifier_id: mods[1].id, name: 'Large (22oz)', price_delta: 25, is_default: false, display_order: 2 },
        { modifier_id: mods[2].id, name: '100% Regular Sweet', price_delta: 0, is_default: true, display_order: 1 },
        { modifier_id: mods[2].id, name: '75% Less Sweet', price_delta: 0, is_default: false, display_order: 2 },
        { modifier_id: mods[2].id, name: '50% Half Sweet', price_delta: 0, is_default: false, display_order: 3 },
        { modifier_id: mods[3].id, name: 'Extra Espresso Shot', price_delta: 35, is_default: false, display_order: 1 },
        { modifier_id: mods[3].id, name: 'Brown Sugar Boba Pearls', price_delta: 25, is_default: false, display_order: 2 },
        { modifier_id: mods[3].id, name: 'Whipped Cream', price_delta: 20, is_default: false, display_order: 3 },
        { modifier_id: mods[3].id, name: 'Oat Milk Upgrade', price_delta: 35, is_default: false, display_order: 4 },
      ]);
    }
  }

  for (const slug of ['golden-mango-boba-smoothie', 'sparkling-green-apple-lychee-soda']) {
    const p = prodBySlug(slug);
    const { data: mods } = await supabase
      .from('product_modifiers')
      .insert([
        { product_id: p.id, name: 'Cup Size', selection_type: 'single', is_required: true, display_order: 1 },
        { product_id: p.id, name: 'Sweetness Level', selection_type: 'single', is_required: true, display_order: 2 },
        { product_id: p.id, name: 'Add-ons', selection_type: 'multiple', is_required: false, display_order: 3 },
      ])
      .select();

    if (mods && mods.length === 3) {
      await supabase.from('modifier_options').insert([
        { modifier_id: mods[0].id, name: 'Regular (16oz)', price_delta: 0, is_default: true, display_order: 1 },
        { modifier_id: mods[0].id, name: 'Large (22oz)', price_delta: 25, is_default: false, display_order: 2 },
        { modifier_id: mods[1].id, name: '100% Regular', price_delta: 0, is_default: true, display_order: 1 },
        { modifier_id: mods[1].id, name: '75% Less Sweet', price_delta: 0, is_default: false, display_order: 2 },
        { modifier_id: mods[2].id, name: 'Boba Pearls', price_delta: 25, is_default: false, display_order: 1 },
        { modifier_id: mods[2].id, name: 'Whipped Cream', price_delta: 20, is_default: false, display_order: 2 },
        { modifier_id: mods[2].id, name: 'Nata de Coco', price_delta: 20, is_default: false, display_order: 3 },
      ]);
    }
  }
}
