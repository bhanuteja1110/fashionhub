-- =============================================================================
-- Famous Fashion Hub — Idempotent Seed Data
-- File: supabase/seed.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Singleton Store Settings
-- -----------------------------------------------------------------------------
INSERT INTO public.store_settings (
  singleton_key,
  store_name,
  logo_url,
  description,
  contact_email,
  contact_phone,
  business_address,
  currency,
  country,
  accent_color,
  announcement_text,
  hero_title,
  hero_description,
  hero_image_url,
  hero_cta_label,
  hero_cta_href,
  hero_secondary_label,
  hero_secondary_href,
  promo_banner_title,
  promo_banner_description,
  promo_banner_image_url,
  promo_banner_cta_label,
  promo_banner_cta_href,
  shipping_charge,
  free_shipping_threshold,
  expected_delivery_text,
  tax_configuration,
  payment_settings,
  return_policy,
  cancellation_policy,
  shipping_policy,
  privacy_policy,
  terms_and_conditions,
  about_us,
  faq_items,
  social_links
) VALUES (
  true,
  'Famous Fashion Hub',
  NULL,
  'Everything you love. One place.',
  'support@famousfashionhub.com',
  '+91 80 4123 9876',
  'Famous Fashion Hub, 42 Indiranagar 100 Feet Road, Bengaluru, Karnataka 560038, India',
  'INR',
  'IN',
  '#2563EB',
  'Complimentary shipping on orders above ₹999 · Use code WELCOME10 for 10% off your first order',
  'Everything you love. One place.',
  'Thoughtfully designed apparel, accessories, electronics, and everyday essentials — curated for lasting quality and effortless style.',
  'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1800&q=85',
  'Explore Collection',
  '/shop',
  'View Bestsellers',
  '/shop?sort=bestseller',
  'Minimalist Essentials, Built to Last',
  'Enjoy flat ₹250 off on orders above ₹1,999 with code FFH250 across all five curated collections.',
  'https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=1600&q=85',
  'Shop Featured',
  '/shop?featured=true',
  99.00,
  999.00,
  '3–5 business days across India',
  '{"enabled": true, "rate_percent": 18, "inclusive": true, "label": "GST (Included)"}'::jsonb,
  '{"cod_enabled": true, "online_enabled": true, "razorpay_enabled": true, "cod_max_order_amount": 50000, "cod_min_advance_amount": 150}'::jsonb,
  'We accept easy returns and exchanges within 14 days of delivery for unused items in original packaging with tags intact. Refunds are issued to the original payment method within 5–7 business days after inspection.',
  'Orders may be cancelled directly from your account before they move to Processing or Packed status. Once shipped, orders cannot be cancelled and may be returned after delivery under our 14-day return policy.',
  'All orders are dispatched within 24–48 business hours from our Bengaluru fulfillment center. Orders above ₹999 qualify for complimentary standard shipping; orders below ₹999 carry a flat ₹99 shipping fee. Live tracking is emailed as soon as your parcel ships.',
  'Famous Fashion Hub respects your privacy. We collect only the information required to process your orders, deliver packages, and provide customer support. Payment card and UPI details are processed securely by our PCI-DSS compliant payment partner and are never stored on Famous Fashion Hub servers.',
  'By placing an order on Famous Fashion Hub, you agree to provide accurate delivery and contact details. Product pricing is displayed in INR inclusive of applicable taxes. Inventory is reserved at checkout and confirmed upon order verification.',
  'Famous Fashion Hub brings together modern wardrobe staples, precision audio and tech gear, refined home objects, and reliable daily essentials under one calm, clutter-free destination. Every product is vetted for materials, longevity, and clean design.',
  '[
    {"question": "How long does shipping take?", "answer": "Orders ship within 24–48 business hours and arrive within 3–5 business days across major Indian cities."},
    {"question": "When do I qualify for free shipping?", "answer": "Orders with a post-discount subtotal of ₹999 or more automatically receive free shipping."},
    {"question": "Which payment methods are accepted?", "answer": "We support secure online payments via UPI, cards, and netbanking through Razorpay, as well as Partial Cash on Delivery (COD) with a minimum ₹150 upfront advance paid online and the remaining balance payable on delivery."},
    {"question": "Can I cancel my order?", "answer": "Yes. You can cancel your order directly from Account → Orders while it is in Pending or Confirmed status."},
    {"question": "How do returns and refunds work?", "answer": "Unused items in original condition can be returned within 14 days of delivery. Approved refunds are processed within 5–7 business days."},
    {"question": "How do I track my shipment?", "answer": "Once your order is marked Shipped, your courier partner and tracking number appear on your order detail page."}
  ]'::jsonb,
  '{"instagram": "https://instagram.com/famousfashionhub", "twitter": "https://x.com/famousfashionhub", "youtube": "https://youtube.com/@famousfashionhub", "linkedin": "https://linkedin.com/company/famousfashionhub"}'::jsonb
)
ON CONFLICT (singleton_key) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Categories (5 core Famous Fashion Hub categories)
-- -----------------------------------------------------------------------------
INSERT INTO public.categories (id, name, slug, description, image_url, banner_url, is_active, display_order)
VALUES
  (
    '10000000-0000-4000-8000-000000000001',
    'Clothing',
    'clothing',
    'Refined everyday apparel crafted from breathable Supima cotton and natural linen.',
    'https://images.unsplash.com/photo-1523381210434-271e8be1f52b?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1600&q=85',
    true,
    1
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    'Fashion Accessories',
    'fashion-accessories',
    'Minimalist leather goods, precision eyewear, and understated finishing pieces.',
    'https://images.unsplash.com/photo-1523170335258-f5ed11844a49?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=1600&q=85',
    true,
    2
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    'Electronics',
    'electronics',
    'Clean-form personal audio, fast charging gear, and travel-ready accessories.',
    'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1600&q=85',
    true,
    3
  ),
  (
    '10000000-0000-4000-8000-000000000004',
    'Home & Living',
    'home-and-living',
    'Tactile ceramics, architectural lighting, and calm objects for modern spaces.',
    'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1600&q=85',
    true,
    4
  ),
  (
    '10000000-0000-4000-8000-000000000005',
    'Daily Essentials',
    'daily-essentials',
    'Insulated drinkware and weather-resistant carry built for daily commutes.',
    'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85',
    'https://images.unsplash.com/photo-1547949003-9792a18a2601?auto=format&fit=crop&w=1600&q=85',
    true,
    5
  )
ON CONFLICT (slug) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Products (10 diverse products across all 5 categories)
-- -----------------------------------------------------------------------------
INSERT INTO public.products (
  id, category_id, name, slug, short_description, description, brand, tags,
  specifications, materials, size_guide, selling_price, original_price, cost_price,
  main_image_url, product_status, is_featured, is_bestseller, sku,
  track_inventory, continue_selling_out_of_stock, low_stock_threshold,
  weight, length_cm, width_cm, height_cm, requires_shipping, seo_title, seo_description
) VALUES
  -- 1. Clothing: Supima Cotton Tee
  (
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'Heavyweight Supima Cotton Crew Tee',
    'heavyweight-supima-cotton-crew-tee',
    '240 GSM combed Supima cotton t-shirt with structured neckline and relaxed drape.',
    'Cut from extra-long-staple 240 GSM Supima cotton, our flagship crew tee holds its architectural shape wash after wash. Pre-shrunk, enzyme-washed for an ultra-smooth handfeel, and finished with a double-ribbed collar that never sags.',
    'Famous Fashion Hub Studio',
    ARRAY['cotton', 't-shirt', 'essentials', 'minimal', 'unisex'],
    '{"Fabric Weight": "240 GSM", "Fit": "Relaxed Regular", "Neckline": "Double-Ribbed Crew", "Care": "Cold machine wash, line dry"}'::jsonb,
    '100% Extra-Long Staple Supima Cotton',
    '{"unit": "inches", "headers": ["Size", "Chest", "Length", "Shoulder"], "rows": [["XS", "37", "26.5", "17"], ["S", "39", "27.5", "17.8"], ["M", "41", "28.5", "18.5"], ["L", "43", "29.5", "19.3"], ["XL", "45", "30.5", "20"], ["XXL", "47", "31.5", "20.8"]]}'::jsonb,
    1299.00, 1699.00, 520.00,
    'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=1000&q=85',
    'published', true, true, 'FFH-CLO-TEE-001',
    true, false, 5, 0.280, 30.00, 24.00, 3.00, true,
    'Heavyweight Supima Cotton Crew Tee | Famous Fashion Hub',
    'Shop the 240 GSM Supima Cotton Crew Tee in Obsidian Black and Cloud White. Available XS to XXL.'
  ),
  -- 2. Clothing: Linen Overshirt
  (
    '20000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000001',
    'Tailored Relaxed Linen Overshirt',
    'tailored-relaxed-linen-overshirt',
    'Breathable European flax linen overshirt with corozo buttons and hidden chest pocket.',
    'Designed as a versatile year-round layer, the Tailored Relaxed Linen Overshirt pairs crisp collar structure with breathable European flax fabric. Wear it buttoned as a standalone shirt or open over a heavyweight tee.',
    'Famous Fashion Hub Studio',
    ARRAY['linen', 'overshirt', 'layering', 'smart-casual'],
    '{"Fabric": "100% European Flax Linen", "Buttons": "Natural Corozo Nut", "Fit": "Relaxed Tailored", "Pockets": "Single Concealed Chest Pocket"}'::jsonb,
    '100% Certified European Flax Linen (195 GSM)',
    '{"unit": "inches", "headers": ["Size", "Chest", "Length", "Sleeve"], "rows": [["S", "41", "28.5", "24.5"], ["M", "43", "29.5", "25"], ["L", "45", "30.5", "25.5"], ["XL", "47", "31.5", "26"], ["XXL", "49", "32", "26.5"]]}'::jsonb,
    2799.00, 3499.00, 1180.00,
    'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=1000&q=85',
    'published', true, false, 'FFH-CLO-OVR-002',
    true, false, 4, 0.360, 34.00, 26.00, 4.00, true,
    'Tailored Relaxed Linen Overshirt | Famous Fashion Hub',
    'Breathable 100% European flax linen overshirt in Stone Beige and Slate Navy.'
  ),
  -- 3. Fashion Accessories: Full-Grain Leather Wallet
  (
    '20000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000002',
    'Full-Grain Minimalist Bi-Fold Wallet',
    'full-grain-minimalist-bifold-wallet',
    'Ultra-slim vegetable-tanned full-grain leather wallet with integrated RFID shielding.',
    'Hand-skived to eliminate pocket bulk, our Minimalist Bi-Fold holds up to 8 cards and flat currency notes while developing a rich patina over years of use. Includes subtle debossed branding and RFID lining.',
    'Famous Fashion Hub Atelier',
    ARRAY['leather', 'wallet', 'rfid', 'minimalist', 'gift'],
    '{"Card Slots": "6 Quick-Access + 2 Hidden", "Protection": "RFID Blocking Lining", "Dimensions": "10.5 x 8.5 x 0.9 cm", "Warranty": "2 Years Craftsmanship"}'::jsonb,
    '100% Vegetable-Tanned Full-Grain Calf Leather',
    NULL,
    1499.00, 1999.00, 560.00,
    'https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=1000&q=85',
    'published', false, true, 'FFH-ACC-WLT-003',
    true, false, 5, 0.120, 12.00, 10.00, 2.50, true,
    'Full-Grain Minimalist Bi-Fold Wallet | Famous Fashion Hub',
    'Slim RFID-protected vegetable-tanned full-grain leather bi-fold wallet.'
  ),
  -- 4. Fashion Accessories: Polarized Sunglasses
  (
    '20000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000002',
    'Polarized Matte Acetate Sunglasses',
    'polarized-matte-acetate-sunglasses',
    'Italian Mazzucchelli bio-acetate frames paired with UV400 polarized nylon lenses.',
    'Engineered with five-barrel stainless steel hinges and anti-reflective polarized lenses, these sunglasses deliver crisp glare-free optics in a balanced, featherweight silhouette. Includes a collapsible microfiber hard case.',
    'Famous Fashion Hub Atelier',
    ARRAY['eyewear', 'sunglasses', 'polarized', 'uv400', 'acetate'],
    '{"Lens": "Polarized UV400 CR-39", "Frame": "Hand-Polished Bio-Acetate", "Bridge / Temple": "50-21-145 mm", "Included": "Hard Case & Microfiber Cloth"}'::jsonb,
    'Bio-Based Cellulose Acetate & Stainless Steel Hinges',
    NULL,
    2199.00, 2899.00, 820.00,
    'https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=1000&q=85',
    'published', true, false, 'FFH-ACC-SUN-004',
    true, false, 5, 0.160, 17.00, 7.50, 5.00, true,
    'Polarized Matte Acetate Sunglasses | Famous Fashion Hub',
    'UV400 polarized bio-acetate sunglasses crafted for everyday clarity.'
  ),
  -- 5. Electronics: Studio ANC Headphones
  (
    '20000000-0000-4000-8000-000000000005',
    '10000000-0000-4000-8000-000000000003',
    'Studio ANC Wireless Headphones',
    'studio-anc-wireless-headphones',
    '42dB hybrid active noise cancellation, 45-hour battery, and spatial acoustic tuning.',
    'Built with custom 40mm beryllium-coated drivers and plush memory-foam earcups, Studio ANC Wireless Headphones immerse you in studio-grade detail while shutting out flights, cafés, and commutes. Supports USB-C fast charging and multipoint Bluetooth 5.4.',
    'Famous Fashion Hub Acoustics',
    ARRAY['headphones', 'anc', 'wireless', 'bluetooth', 'audio'],
    '{"Driver": "40mm Dynamic", "ANC Depth": "Up to 42dB Hybrid", "Battery Life": "45 hrs (ANC On) / 60 hrs (Off)", "Connectivity": "Bluetooth 5.4 Multipoint + 3.5mm + USB-C"}'::jsonb,
    'Anodized Aluminum Yokes & Protein Leather Memory Foam',
    NULL,
    6999.00, 8999.00, 3400.00,
    'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1000&q=85',
    'published', true, true, 'FFH-ELC-ANC-005',
    true, false, 4, 0.480, 22.00, 19.00, 9.00, true,
    'Studio ANC Wireless Headphones | Famous Fashion Hub',
    '42dB Hybrid ANC wireless headphones with 45-hour battery life and Bluetooth 5.4.'
  ),
  -- 6. Electronics: MagCharge Slim Power Bank
  (
    '20000000-0000-4000-8000-000000000006',
    '10000000-0000-4000-8000-000000000003',
    'MagCharge Qi2 Slim Power Bank',
    'magcharge-qi2-slim-power-bank',
    '15W Qi2 magnetic wireless + 30W USB-C PD fast charging in a machined aluminum shell.',
    'Snap effortlessly onto MagSafe and Qi2 smartphones for tangle-free 15W wireless top-ups, or plug into the bidirectional 30W USB-C PD port to charge tablets and ultrabooks. Equipped with precision thermal sensors and pass-through charging.',
    'Famous Fashion Hub Acoustics',
    ARRAY['power-bank', 'qi2', 'magsafe', 'usb-c', 'travel'],
    '{"Wireless Output": "15W Qi2 Certified", "Wired Output": "30W USB-C PD", "Enclosure": "CNC Bead-Blasted Aluminum", "Safety": "Multi-Layer Thermal & Surge Guard"}'::jsonb,
    'CNC Aluminum Alloy & Silicone Magnetic Pad',
    NULL,
    2999.00, 3799.00, 1390.00,
    'https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?auto=format&fit=crop&w=1000&q=85',
    'published', false, true, 'FFH-ELC-PWR-006',
    true, false, 5, 0.240, 12.00, 8.00, 2.50, true,
    'MagCharge Qi2 Slim Power Bank | Famous Fashion Hub',
    'Slim aluminum 15W Qi2 magnetic and 30W USB-C PD power bank in 10,000mAh and 20,000mAh.'
  ),
  -- 7. Home & Living: Stoneware Pour-Over Coffee Set
  (
    '20000000-0000-4000-8000-000000000007',
    '10000000-0000-4000-8000-000000000004',
    'Matte Stoneware Pour-Over Coffee Set',
    'matte-stoneware-pour-over-coffee-set',
    'High-fired spiral-rib dripper and 600ml server crafted for clean manual coffee extraction.',
    'Wheel-inspired ribbed ceramic geometry maintains thermal stability throughout extraction, yielding sweet, balanced filter coffee every morning. Dishwasher and microwave safe, compatible with standard V60-02 paper filters.',
    'Famous Fashion Hub Home',
    ARRAY['coffee', 'ceramic', 'stoneware', 'pour-over', 'kitchen'],
    '{"Capacity": "600 ml (2–3 Cups)", "Filter Compatibility": "V60 Size 02", "Finish": "Satin Matte Glaze", "Care": "Dishwasher & Microwave Safe"}'::jsonb,
    'High-Fired Lead-Free Stoneware Ceramic',
    NULL,
    2499.00, 3199.00, 980.00,
    'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=1000&q=85',
    'published', true, false, 'FFH-HOM-COF-007',
    true, false, 4, 0.850, 20.00, 18.00, 22.00, true,
    'Matte Stoneware Pour-Over Coffee Set | Famous Fashion Hub',
    'High-fired matte stoneware dripper and 600ml coffee carafe in Charcoal and Oat Cream.'
  ),
  -- 8. Home & Living: Architectural Desk Lamp
  (
    '20000000-0000-4000-8000-000000000008',
    '10000000-0000-4000-8000-000000000004',
    'Architectural Brushed Aluminum Desk Lamp',
    'architectural-brushed-aluminum-desk-lamp',
    'CRI 95+ eye-care LED task lamp with stepless touch dimmer and warm-to-daylight tuning.',
    'Machined from solid aerospace-grade aluminum with precision friction hinges, this minimalist desk lamp delivers flicker-free high-CRI illumination ideal for long studio and coding sessions. Features subtle touch brightness and color-temperature controls.',
    'Famous Fashion Hub Home',
    ARRAY['lamp', 'lighting', 'desk', 'workspace', 'minimal'],
    '{"Color Rendering": "CRI 95+ Full-Spectrum LED", "Color Temp": "2700K – 5500K Stepless", "Power": "12W USB-C Adapter Included", "Lifespan": "50,000 Hours"}'::jsonb,
    'Brushed Anodized Aluminum & Weighted Steel Base',
    NULL,
    3899.00, 4999.00, 1750.00,
    'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=1000&q=85',
    'published', false, false, 'FFH-HOM-LMP-008',
    true, false, 5, 1.350, 44.00, 16.00, 14.00, true,
    'Architectural Brushed Aluminum Desk Lamp | Famous Fashion Hub',
    'High-CRI brushed aluminum LED desk lamp with stepless touch dimming.'
  ),
  -- 9. Daily Essentials: Vacuum Insulated Tumbler
  (
    '20000000-0000-4000-8000-000000000009',
    '10000000-0000-4000-8000-000000000005',
    'Vacuum Insulated Matte Tumbler',
    'vacuum-insulated-matte-tumbler',
    'Double-wall 18/8 stainless steel tumbler keeping drinks iced for 24h or hot for 12h.',
    'Powder-coated for a condensation-free grip and tapered to fit standard car cupholders, our Vacuum Insulated Tumbler features a leak-resistant magnetic sip lid and electropolished interior that never retains flavors.',
    'Famous Fashion Hub Carry',
    ARRAY['tumbler', 'bottle', 'insulated', 'hydration', 'daily'],
    '{"Insulation": "Copper-Lined Double-Wall Vacuum", "Cold / Hot": "24 Hours Cold / 12 Hours Hot", "Material": "Food-Grade 18/8 Stainless Steel", "Lid": "BPA-Free Leak-Resistant Sip Lid"}'::jsonb,
    '18/8 Pro-Grade Stainless Steel & BPA-Free Tritan Lid',
    NULL,
    1199.00, 1599.00, 460.00,
    'https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=1000&q=85',
    'published', false, true, 'FFH-ESS-TMB-009',
    true, false, 6, 0.340, 22.00, 9.00, 9.00, true,
    'Vacuum Insulated Matte Tumbler | Famous Fashion Hub',
    'Double-wall stainless steel insulated tumbler in 600ml and 900ml capacities.'
  ),
  -- 10. Daily Essentials: Commuter Daypack 22L
  (
    '20000000-0000-4000-8000-000000000010',
    '10000000-0000-4000-8000-000000000005',
    'Water-Repellent Commuter Daypack 22L',
    'water-repellent-commuter-daypack-22l',
    'Recycled ballistic nylon backpack with suspended 16" laptop sleeve and luggage pass-through.',
    'Engineered for seamless transitions from office to weekend flights, the Commuter Daypack 22L stands upright on its own, protects tech in a suspended micro-fleece compartment, and shrugs off sudden downpours with YKK AquaGuard zippers.',
    'Famous Fashion Hub Carry',
    ARRAY['backpack', 'commuter', 'laptop', 'water-repellent', 'travel'],
    '{"Volume": "22 Liters", "Laptop Sleeve": "Suspended up to 16-inch MacBook Pro", "Zippers": "YKK AquaGuard Water-Resistant", "Dimensions": "46 x 30 x 16 cm"}'::jsonb,
    '840D Recycled Ballistic Nylon with DWR Coating',
    NULL,
    3499.00, 4499.00, 1520.00,
    'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=1000&q=85',
    'published', true, false, 'FFH-ESS-BAG-010',
    true, false, 5, 0.920, 46.00, 30.00, 16.00, true,
    'Water-Repellent Commuter Daypack 22L | Famous Fashion Hub',
    'Minimalist 22L weather-resistant laptop backpack in Charcoal and Olive Slate.'
  )
ON CONFLICT (slug) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. Product Gallery Images
-- -----------------------------------------------------------------------------
INSERT INTO public.product_images (id, product_id, image_url, alt_text, display_order, is_primary)
VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=1000&q=85', 'Heavyweight Supima Cotton Crew Tee front view', 0, true),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?auto=format&fit=crop&w=1000&q=85', 'Heavyweight Supima Cotton Crew Tee Obsidian Black', 1, false),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=1000&q=85', 'Tailored Relaxed Linen Overshirt front', 0, true),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000002', 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?auto=format&fit=crop&w=1000&q=85', 'Tailored Relaxed Linen Overshirt detail', 1, false),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000003', 'https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=1000&q=85', 'Full-Grain Minimalist Bi-Fold Wallet', 0, true),
  ('30000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000004', 'https://images.unsplash.com/photo-1572635196237-14b3f281503f?auto=format&fit=crop&w=1000&q=85', 'Polarized Matte Acetate Sunglasses', 0, true),
  ('30000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000004', 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=1000&q=85', 'Polarized Sunglasses side angle', 1, false),
  ('30000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000005', 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1000&q=85', 'Studio ANC Wireless Headphones', 0, true),
  ('30000000-0000-4000-8000-000000000009', '20000000-0000-4000-8000-000000000005', 'https://images.unsplash.com/photo-1546435770-a3e426bf472b?auto=format&fit=crop&w=1000&q=85', 'Studio ANC Wireless Headphones profile', 1, false),
  ('30000000-0000-4000-8000-000000000010', '20000000-0000-4000-8000-000000000006', 'https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?auto=format&fit=crop&w=1000&q=85', 'MagCharge Qi2 Slim Power Bank', 0, true),
  ('30000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000007', 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=1000&q=85', 'Matte Stoneware Pour-Over Coffee Set', 0, true),
  ('30000000-0000-4000-8000-000000000012', '20000000-0000-4000-8000-000000000008', 'https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=1000&q=85', 'Architectural Brushed Aluminum Desk Lamp', 0, true),
  ('30000000-0000-4000-8000-000000000013', '20000000-0000-4000-8000-000000000009', 'https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=1000&q=85', 'Vacuum Insulated Matte Tumbler', 0, true),
  ('30000000-0000-4000-8000-000000000014', '20000000-0000-4000-8000-000000000010', 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=1000&q=85', 'Water-Repellent Commuter Daypack 22L', 0, true)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. Product Variants (realistic attributes, SKUs, and stock levels)
-- Canonical attributes_fingerprint format: lowercase sorted "key=value|key2=value2"
-- -----------------------------------------------------------------------------
INSERT INTO public.product_variants (
  id, product_id, title, sku, attributes, attributes_fingerprint,
  price_override, original_price_override, stock_quantity, is_available
) VALUES
  -- Product 1: Heavyweight Supima Cotton Crew Tee (XS-XXL + Colors)
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Obsidian Black / XS', 'FFH-CLO-TEE-BLK-XS',  '{"Color": "Obsidian Black", "Size": "XS"}'::jsonb,  'color=obsidian black|size=xs',  NULL, NULL, 18, true),
  ('40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'Obsidian Black / S',  'FFH-CLO-TEE-BLK-S',   '{"Color": "Obsidian Black", "Size": "S"}'::jsonb,   'color=obsidian black|size=s',   NULL, NULL, 24, true),
  ('40000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', 'Obsidian Black / M',  'FFH-CLO-TEE-BLK-M',   '{"Color": "Obsidian Black", "Size": "M"}'::jsonb,   'color=obsidian black|size=m',   NULL, NULL, 32, true),
  ('40000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', 'Obsidian Black / L',  'FFH-CLO-TEE-BLK-L',   '{"Color": "Obsidian Black", "Size": "L"}'::jsonb,   'color=obsidian black|size=l',   NULL, NULL, 28, true),
  ('40000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001', 'Obsidian Black / XL', 'FFH-CLO-TEE-BLK-XL',  '{"Color": "Obsidian Black", "Size": "XL"}'::jsonb,  'color=obsidian black|size=xl',  NULL, NULL, 16, true),
  ('40000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000001', 'Obsidian Black / XXL','FFH-CLO-TEE-BLK-XXL', '{"Color": "Obsidian Black", "Size": "XXL"}'::jsonb, 'color=obsidian black|size=xxl', NULL, NULL, 9,  true),
  ('40000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000001', 'Cloud White / M',     'FFH-CLO-TEE-WHT-M',   '{"Color": "Cloud White", "Size": "M"}'::jsonb,      'color=cloud white|size=m',      NULL, NULL, 22, true),
  ('40000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000001', 'Cloud White / L',     'FFH-CLO-TEE-WHT-L',   '{"Color": "Cloud White", "Size": "L"}'::jsonb,      'color=cloud white|size=l',      NULL, NULL, 19, true),

  -- Product 2: Tailored Relaxed Linen Overshirt
  ('40000000-0000-4000-8000-000000000009', '20000000-0000-4000-8000-000000000002', 'Stone Beige / S',  'FFH-CLO-OVR-BGE-S',  '{"Color": "Stone Beige", "Size": "S"}'::jsonb,  'color=stone beige|size=s',  NULL, NULL, 12, true),
  ('40000000-0000-4000-8000-000000000010', '20000000-0000-4000-8000-000000000002', 'Stone Beige / M',  'FFH-CLO-OVR-BGE-M',  '{"Color": "Stone Beige", "Size": "M"}'::jsonb,  'color=stone beige|size=m',  NULL, NULL, 15, true),
  ('40000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000002', 'Stone Beige / L',  'FFH-CLO-OVR-BGE-L',  '{"Color": "Stone Beige", "Size": "L"}'::jsonb,  'color=stone beige|size=l',  NULL, NULL, 14, true),
  ('40000000-0000-4000-8000-000000000012', '20000000-0000-4000-8000-000000000002', 'Slate Navy / M',   'FFH-CLO-OVR-NVY-M',  '{"Color": "Slate Navy", "Size": "M"}'::jsonb,   'color=slate navy|size=m',   NULL, NULL, 11, true),
  ('40000000-0000-4000-8000-000000000013', '20000000-0000-4000-8000-000000000002', 'Slate Navy / XL',  'FFH-CLO-OVR-NVY-XL', '{"Color": "Slate Navy", "Size": "XL"}'::jsonb,  'color=slate navy|size=xl',  NULL, NULL, 3,  true),

  -- Product 3: Full-Grain Minimalist Bi-Fold Wallet
  ('40000000-0000-4000-8000-000000000014', '20000000-0000-4000-8000-000000000003', 'Espresso Brown', 'FFH-ACC-WLT-ESP', '{"Color": "Espresso Brown"}'::jsonb, 'color=espresso brown', NULL, NULL, 25, true),
  ('40000000-0000-4000-8000-000000000015', '20000000-0000-4000-8000-000000000003', 'Jet Black',      'FFH-ACC-WLT-BLK', '{"Color": "Jet Black"}'::jsonb,      'color=jet black',      NULL, NULL, 30, true),
  ('40000000-0000-4000-8000-000000000016', '20000000-0000-4000-8000-000000000003', 'Saddle Tan',     'FFH-ACC-WLT-TAN', '{"Color": "Saddle Tan"}'::jsonb,     'color=saddle tan',     NULL, NULL, 14, true),

  -- Product 4: Polarized Matte Acetate Sunglasses
  ('40000000-0000-4000-8000-000000000017', '20000000-0000-4000-8000-000000000004', 'Matte Black / Smoke Lens', 'FFH-ACC-SUN-BLK', '{"Color": "Matte Black", "Lens": "Smoke"}'::jsonb, 'color=matte black|lens=smoke', NULL, NULL, 20, true),
  ('40000000-0000-4000-8000-000000000018', '20000000-0000-4000-8000-000000000004', 'Tortoise / Amber Lens',    'FFH-ACC-SUN-TRT', '{"Color": "Tortoise", "Lens": "Amber"}'::jsonb,    'color=tortoise|lens=amber',    NULL, NULL, 16, true),

  -- Product 5: Studio ANC Wireless Headphones
  ('40000000-0000-4000-8000-000000000019', '20000000-0000-4000-8000-000000000005', 'Graphite Matte', 'FFH-ELC-ANC-GRP', '{"Color": "Graphite Matte"}'::jsonb, 'color=graphite matte', NULL, NULL, 15, true),
  ('40000000-0000-4000-8000-000000000020', '20000000-0000-4000-8000-000000000005', 'Silver Mist',    'FFH-ELC-ANC-SLV', '{"Color": "Silver Mist"}'::jsonb,    'color=silver mist',    NULL, NULL, 12, true),

  -- Product 6: MagCharge Qi2 Slim Power Bank
  ('40000000-0000-4000-8000-000000000021', '20000000-0000-4000-8000-000000000006', 'Space Grey / 10,000mAh',    'FFH-ELC-PWR-GRY-10K', '{"Capacity": "10000mAh", "Color": "Space Grey"}'::jsonb,    'capacity=10000mah|color=space grey',    NULL,    NULL,    28, true),
  ('40000000-0000-4000-8000-000000000022', '20000000-0000-4000-8000-000000000006', 'Glacier White / 10,000mAh', 'FFH-ELC-PWR-WHT-10K', '{"Capacity": "10000mAh", "Color": "Glacier White"}'::jsonb, 'capacity=10000mah|color=glacier white', NULL,    NULL,    20, true),
  ('40000000-0000-4000-8000-000000000023', '20000000-0000-4000-8000-000000000006', 'Space Grey / 20,000mAh',    'FFH-ELC-PWR-GRY-20K', '{"Capacity": "20000mAh", "Color": "Space Grey"}'::jsonb,    'capacity=20000mah|color=space grey',    4299.00, 5299.00, 14, true),

  -- Product 7: Matte Stoneware Pour-Over Coffee Set
  ('40000000-0000-4000-8000-000000000024', '20000000-0000-4000-8000-000000000007', 'Charcoal Matte', 'FFH-HOM-COF-CHR', '{"Color": "Charcoal Matte"}'::jsonb, 'color=charcoal matte', NULL, NULL, 18, true),
  ('40000000-0000-4000-8000-000000000025', '20000000-0000-4000-8000-000000000007', 'Oat Cream',      'FFH-HOM-COF-OAT', '{"Color": "Oat Cream"}'::jsonb,      'color=oat cream',      NULL, NULL, 14, true),

  -- Product 8: Architectural Brushed Aluminum Desk Lamp
  ('40000000-0000-4000-8000-000000000026', '20000000-0000-4000-8000-000000000008', 'Anodized Silver', 'FFH-HOM-LMP-SLV', '{"Finish": "Anodized Silver"}'::jsonb, 'finish=anodized silver', NULL, NULL, 10, true),
  ('40000000-0000-4000-8000-000000000027', '20000000-0000-4000-8000-000000000008', 'Matte Black',     'FFH-HOM-LMP-BLK', '{"Finish": "Matte Black"}'::jsonb,     'finish=matte black',     NULL, NULL, 3,  true),

  -- Product 9: Vacuum Insulated Matte Tumbler
  ('40000000-0000-4000-8000-000000000028', '20000000-0000-4000-8000-000000000009', 'Cobalt Blue / 600ml',    'FFH-ESS-TMB-BLU-600', '{"Capacity": "600ml", "Color": "Cobalt Blue"}'::jsonb,    'capacity=600ml|color=cobalt blue',    NULL,    NULL,    35, true),
  ('40000000-0000-4000-8000-000000000029', '20000000-0000-4000-8000-000000000009', 'Obsidian Black / 600ml', 'FFH-ESS-TMB-BLK-600', '{"Capacity": "600ml", "Color": "Obsidian Black"}'::jsonb, 'capacity=600ml|color=obsidian black', NULL,    NULL,    40, true),
  ('40000000-0000-4000-8000-000000000030', '20000000-0000-4000-8000-000000000009', 'Obsidian Black / 900ml', 'FFH-ESS-TMB-BLK-900', '{"Capacity": "900ml", "Color": "Obsidian Black"}'::jsonb, 'capacity=900ml|color=obsidian black', 1499.00, 1999.00, 22, true),

  -- Product 10: Water-Repellent Commuter Daypack 22L
  ('40000000-0000-4000-8000-000000000031', '20000000-0000-4000-8000-000000000010', 'Charcoal / 22L',    'FFH-ESS-BAG-CHR-22', '{"Capacity": "22L", "Color": "Charcoal"}'::jsonb,    'capacity=22l|color=charcoal',    NULL, NULL, 19, true),
  ('40000000-0000-4000-8000-000000000032', '20000000-0000-4000-8000-000000000010', 'Olive Slate / 22L', 'FFH-ESS-BAG-OLV-22', '{"Capacity": "22L", "Color": "Olive Slate"}'::jsonb, 'capacity=22l|color=olive slate', NULL, NULL, 4,  true)
ON CONFLICT (sku) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. Active Promotional Coupons
-- -----------------------------------------------------------------------------
INSERT INTO public.coupons (
  id, code, discount_type, discount_value, minimum_purchase, maximum_discount,
  start_at, expires_at, usage_limit, usage_count, per_customer_limit, is_active
) VALUES
  (
    '50000000-0000-4000-8000-000000000001',
    'WELCOME10',
    'percentage',
    10.00,
    799.00,
    500.00,
    timezone('utc', now()) - interval '1 day',
    timezone('utc', now()) + interval '365 days',
    NULL,
    0,
    1,
    true
  ),
  (
    '50000000-0000-4000-8000-000000000002',
    'FFH250',
    'fixed',
    250.00,
    1999.00,
    NULL,
    timezone('utc', now()) - interval '1 day',
    timezone('utc', now()) + interval '365 days',
    1000,
    0,
    3,
    true
  )
ON CONFLICT (code) DO NOTHING;
