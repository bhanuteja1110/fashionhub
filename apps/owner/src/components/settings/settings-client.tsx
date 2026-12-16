"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  CreditCard,
  Mail,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  DEFAULT_COD_MIN_ADVANCE_AMOUNT,
  formatCurrency,
  storeSettingsSchema,
  type FaqItem,
  type StoreSettings,
} from "@spread/shared";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Input,
  Select,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  useToast,
} from "@spread/ui";
import { ImageUpload } from "@/components/common/image-upload";
import type { ServerIntegrationStatus } from "@/lib/owner-data";

const ACCENT_PRESETS = ["#1D4ED8", "#111318", "#0F766E", "#7C3AED", "#B45309", "#BE123C"];

const CURRENCY_OPTIONS = [
  { value: "INR", label: "INR — Indian Rupee (₹)" },
  { value: "USD", label: "USD — US Dollar ($)" },
  { value: "EUR", label: "EUR — Euro (€)" },
  { value: "GBP", label: "GBP — British Pound (£)" },
];

export interface SettingsClientProps {
  initialSettings: StoreSettings | null;
  integrations: ServerIntegrationStatus;
  canMutate: boolean;
}

export function SettingsClient({
  initialSettings,
  integrations,
  canMutate,
}: SettingsClientProps) {
  const router = useRouter();
  const { toast } = useToast();

  // Tab 1: General
  const [storeName, setStoreName] = React.useState(initialSettings?.store_name ?? "Famous Fashion Hub");
  const [logoUrl, setLogoUrl] = React.useState<string | null>(initialSettings?.logo_url ?? null);
  const [description, setDescription] = React.useState(
    initialSettings?.description ?? "Everything you love. One place."
  );
  const [contactEmail, setContactEmail] = React.useState(
    initialSettings?.contact_email ?? "support@famousfashionhub.in"
  );
  const [contactPhone, setContactPhone] = React.useState(
    initialSettings?.contact_phone ?? "+91 98765 43210"
  );
  const [businessAddress, setBusinessAddress] = React.useState(
    initialSettings?.business_address ?? ""
  );

  // Tab 2: Appearance
  const [accentColor, setAccentColor] = React.useState(
    initialSettings?.accent_color ?? "#1D4ED8"
  );
  const [announcementText, setAnnouncementText] = React.useState(
    initialSettings?.announcement_text ?? ""
  );
  const [heroImageUrl, setHeroImageUrl] = React.useState<string | null>(
    initialSettings?.hero_image_url ?? null
  );
  const [heroTitle, setHeroTitle] = React.useState(
    initialSettings?.hero_title ?? "Everything you love. One place."
  );
  const [heroDescription, setHeroDescription] = React.useState(
    initialSettings?.hero_description ??
      "Thoughtfully designed apparel, accessories, electronics, and home essentials."
  );
  const [heroCtaLabel, setHeroCtaLabel] = React.useState(
    initialSettings?.hero_cta_label ?? "Shop Collection"
  );
  const [heroCtaHref, setHeroCtaHref] = React.useState(initialSettings?.hero_cta_href ?? "/shop");
  const [heroSecondaryLabel, setHeroSecondaryLabel] = React.useState(
    initialSettings?.hero_secondary_label ?? ""
  );
  const [heroSecondaryHref, setHeroSecondaryHref] = React.useState(
    initialSettings?.hero_secondary_href ?? ""
  );
  const [promoTitle, setPromoTitle] = React.useState(
    initialSettings?.promo_banner_title ?? ""
  );
  const [promoDescription, setPromoDescription] = React.useState(
    initialSettings?.promo_banner_description ?? ""
  );
  const [promoImageUrl, setPromoImageUrl] = React.useState<string | null>(
    initialSettings?.promo_banner_image_url ?? null
  );
  const [promoCtaLabel, setPromoCtaLabel] = React.useState(
    initialSettings?.promo_banner_cta_label ?? ""
  );
  const [promoCtaHref, setPromoCtaHref] = React.useState(
    initialSettings?.promo_banner_cta_href ?? ""
  );

  // Tab 3: Business Configuration
  const [currency, setCurrency] = React.useState(initialSettings?.currency ?? "INR");
  const [country, setCountry] = React.useState(initialSettings?.country ?? "IN");
  const [shippingCharge, setShippingCharge] = React.useState(
    String(initialSettings?.shipping_charge ?? 99)
  );
  const [freeShippingThreshold, setFreeShippingThreshold] = React.useState(
    String(initialSettings?.free_shipping_threshold ?? 999)
  );
  const [expectedDeliveryText, setExpectedDeliveryText] = React.useState(
    initialSettings?.expected_delivery_text ?? "3–5 business days"
  );
  const [taxEnabled, setTaxEnabled] = React.useState(
    initialSettings?.tax_configuration?.enabled ?? true
  );
  const [taxRatePercent, setTaxRatePercent] = React.useState(
    String(initialSettings?.tax_configuration?.rate_percent ?? 0)
  );
  const [taxInclusive, setTaxInclusive] = React.useState(
    initialSettings?.tax_configuration?.inclusive ?? true
  );
  const [taxLabel, setTaxLabel] = React.useState(
    initialSettings?.tax_configuration?.label ?? "GST"
  );
  const [returnPolicy, setReturnPolicy] = React.useState(initialSettings?.return_policy ?? "");
  const [cancellationPolicy, setCancellationPolicy] = React.useState(
    initialSettings?.cancellation_policy ?? ""
  );
  const [shippingPolicy, setShippingPolicy] = React.useState(
    initialSettings?.shipping_policy ?? ""
  );
  const [privacyPolicy, setPrivacyPolicy] = React.useState(initialSettings?.privacy_policy ?? "");
  const [termsAndConditions, setTermsAndConditions] = React.useState(
    initialSettings?.terms_and_conditions ?? ""
  );
  const [aboutUs, setAboutUs] = React.useState(initialSettings?.about_us ?? "");
  const [faqItems, setFaqItems] = React.useState<FaqItem[]>(initialSettings?.faq_items ?? []);

  const [instagram, setInstagram] = React.useState(initialSettings?.social_links?.instagram ?? "");
  const [twitter, setTwitter] = React.useState(initialSettings?.social_links?.twitter ?? "");
  const [facebook, setFacebook] = React.useState(initialSettings?.social_links?.facebook ?? "");
  const [youtube, setYoutube] = React.useState(initialSettings?.social_links?.youtube ?? "");
  const [linkedin, setLinkedin] = React.useState(initialSettings?.social_links?.linkedin ?? "");
  const [pinterest, setPinterest] = React.useState(initialSettings?.social_links?.pinterest ?? "");

  // Tab 4: Payment Settings (NO secrets ever stored here!)
  const [codEnabled, setCodEnabled] = React.useState(
    initialSettings?.payment_settings?.cod_enabled ?? true
  );
  const [onlineEnabled, setOnlineEnabled] = React.useState(
    initialSettings?.payment_settings?.online_enabled ?? true
  );
  const [razorpayEnabled, setRazorpayEnabled] = React.useState(
    initialSettings?.payment_settings?.razorpay_enabled ?? true
  );
  const [codMaxAmount, setCodMaxAmount] = React.useState(
    initialSettings?.payment_settings?.cod_max_order_amount != null
      ? String(initialSettings.payment_settings.cod_max_order_amount)
      : ""
  );
  const [codMinAdvanceAmount, setCodMinAdvanceAmount] = React.useState(
    initialSettings?.payment_settings?.cod_min_advance_amount != null
      ? String(initialSettings.payment_settings.cod_min_advance_amount)
      : String(DEFAULT_COD_MIN_ADVANCE_AMOUNT)
  );

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const incompleteFaqIndices = React.useMemo(() => {
    const set = new Set<number>();
    faqItems.forEach((item, idx) => {
      const hasQuestion = item.question.trim().length > 0;
      const hasAnswer = item.answer.trim().length > 0;
      if (hasQuestion !== hasAnswer) {
        set.add(idx);
      }
    });
    return set;
  }, [faqItems]);

  async function handleSaveAll(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (incompleteFaqIndices.size > 0) {
      const msg =
        "One or more FAQ items are missing a question or answer. Complete both fields or remove incomplete FAQ items before saving.";
      setError(msg);
      toast({
        variant: "warning",
        title: "Incomplete FAQ items",
        description: msg,
      });
      return;
    }

    const candidate = {
      store_name: storeName.trim(),
      logo_url: logoUrl,
      description: description.trim(),
      contact_email: contactEmail.trim(),
      contact_phone: contactPhone.trim(),
      business_address: businessAddress.trim(),
      currency: currency.trim().toUpperCase(),
      country: country.trim().toUpperCase(),
      accent_color: accentColor.trim(),
      announcement_text: announcementText.trim() || null,
      hero_title: heroTitle.trim(),
      hero_description: heroDescription.trim(),
      hero_image_url: heroImageUrl,
      hero_cta_label: heroCtaLabel.trim(),
      hero_cta_href: heroCtaHref.trim(),
      hero_secondary_label: heroSecondaryLabel.trim() || null,
      hero_secondary_href: heroSecondaryHref.trim() || null,
      promo_banner_title: promoTitle.trim() || null,
      promo_banner_description: promoDescription.trim() || null,
      promo_banner_image_url: promoImageUrl,
      promo_banner_cta_label: promoCtaLabel.trim() || null,
      promo_banner_cta_href: promoCtaHref.trim() || null,
      shipping_charge: Number(shippingCharge || 0),
      free_shipping_threshold: Number(freeShippingThreshold || 0),
      expected_delivery_text: expectedDeliveryText.trim(),
      tax_configuration: {
        enabled: taxEnabled,
        rate_percent: Number(taxRatePercent || 0),
        inclusive: taxInclusive,
        label: taxLabel.trim() || "GST",
      },
      payment_settings: {
        cod_enabled: codEnabled,
        online_enabled: onlineEnabled,
        razorpay_enabled: razorpayEnabled,
        cod_max_order_amount: codMaxAmount.trim() ? Number(codMaxAmount) : null,
        cod_min_advance_amount: codMinAdvanceAmount.trim() ? Number(codMinAdvanceAmount) : 0,
      },
      return_policy: returnPolicy.trim(),
      cancellation_policy: cancellationPolicy.trim(),
      shipping_policy: shippingPolicy.trim(),
      privacy_policy: privacyPolicy.trim(),
      terms_and_conditions: termsAndConditions.trim(),
      about_us: aboutUs.trim(),
      faq_items: faqItems
        .map((item) => ({
          question: item.question.trim(),
          answer: item.answer.trim(),
        }))
        .filter((item) => item.question.length > 0 && item.answer.length > 0),
      social_links: {
        instagram: instagram.trim() || null,
        twitter: twitter.trim() || null,
        facebook: facebook.trim() || null,
        youtube: youtube.trim() || null,
        linkedin: linkedin.trim() || null,
        pinterest: pinterest.trim() || null,
      },
    };

    const parsed = storeSettingsSchema.safeParse(candidate);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Please review your store settings.";
      setError(msg);
      toast({ variant: "error", title: "Validation error", description: msg });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to save store settings.");
      }

      toast({
        variant: "success",
        title: "Store settings saved",
        description: "Storefront branding, shipping, and checkout rules have been refreshed.",
      });
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save settings.";
      setError(msg);
      toast({ variant: "error", title: "Save failed", description: msg });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSaveAll} className="space-y-6 pb-12">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink-primary">
            Store Settings
          </h2>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Manage brand identity, storefront homepage banners, shipping/tax rules, and payments.
          </p>
        </div>

        {canMutate ? (
          <Button
            type="submit"
            loading={saving}
            leftIcon={<Save className="h-4 w-4" />}
          >
            Save Settings
          </Button>
        ) : null}
      </div>

      {!canMutate ? (
        <Alert
          variant="info"
          title="Read-only Staff Access"
          description="Only store owners may modify global store settings."
        />
      ) : null}

      {error ? (
        <Alert variant="error" title="Could not save settings" description={error} onDismiss={() => setError(null)} />
      ) : null}

      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
          <TabsTrigger value="business">Business Configuration</TabsTrigger>
          <TabsTrigger value="payments">Payment Settings</TabsTrigger>
        </TabsList>

        {/* TAB 1: GENERAL */}
        <TabsContent value="general" className="space-y-6">
          <Card>
            <CardHeader className="border-b border-border-subtle">
              <CardTitle>Store Identity &amp; Contact</CardTitle>
              <CardDescription>
                Displayed across the storefront header, footer, emails, and contact page.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              <div className="grid gap-4 md:grid-cols-2">
                <FormField label="Store Name" required>
                  <Input
                    value={storeName}
                    disabled={!canMutate}
                    onChange={(e) => setStoreName(e.target.value)}
                  />
                </FormField>
                <FormField label="Contact Email" required>
                  <Input
                    type="email"
                    value={contactEmail}
                    disabled={!canMutate}
                    onChange={(e) => setContactEmail(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <FormField label="Contact Phone" required>
                  <Input
                    value={contactPhone}
                    disabled={!canMutate}
                    onChange={(e) => setContactPhone(e.target.value)}
                  />
                </FormField>
                <FormField label="Short Store Tagline">
                  <Input
                    value={description}
                    disabled={!canMutate}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField label="Business Address">
                <Textarea
                  rows={3}
                  placeholder="Registered office / warehouse address..."
                  value={businessAddress}
                  disabled={!canMutate}
                  onChange={(e) => setBusinessAddress(e.target.value)}
                />
              </FormField>

              <div className="max-w-md">
                <ImageUpload
                  bucket="store-assets"
                  label="Store Logo (store-assets bucket)"
                  hint="Supports PNG, WebP, JPG, or AVIF (up to 5 MB)."
                  aspectClassName="aspect-[3/1]"
                  disabled={!canMutate}
                  value={logoUrl}
                  onChange={setLogoUrl}
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: APPEARANCE */}
        <TabsContent value="appearance" className="space-y-6">
          <Card>
            <CardHeader className="border-b border-border-subtle">
              <CardTitle>Theme Accent &amp; Announcement Bar</CardTitle>
              <CardDescription>
                Restrained accent styling and optional top-of-site storefront announcement.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              <div className="grid gap-4 md:grid-cols-2">
                <FormField label="Primary Accent Color (Hex)" required>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      aria-label="Pick accent color"
                      value={/^#[0-9A-Fa-f]{6}$/.test(accentColor) ? accentColor : "#1D4ED8"}
                      disabled={!canMutate}
                      onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                      className="h-10 w-12 cursor-pointer rounded-md border border-border-subtle bg-bg-primary p-1"
                    />
                    <Input
                      className="font-mono uppercase"
                      value={accentColor}
                      disabled={!canMutate}
                      onChange={(e) => setAccentColor(e.target.value)}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ACCENT_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        disabled={!canMutate}
                        onClick={() => setAccentColor(hex)}
                        title={hex}
                        aria-label={`Use accent ${hex}`}
                        className="h-6 w-6 rounded-full border border-border-subtle"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </FormField>

                <FormField
                  label="Announcement Bar Text"
                  hint="Leave blank to hide the storefront announcement bar."
                >
                  <Input
                    placeholder="Free express shipping on orders over ₹999"
                    value={announcementText}
                    disabled={!canMutate}
                    onChange={(e) => setAnnouncementText(e.target.value)}
                  />
                </FormField>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-border-subtle">
              <CardTitle>Homepage Editorial Hero</CardTitle>
              <CardDescription>
                Primary visual showcase displayed at the top of the Famous Fashion Hub homepage.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              <ImageUpload
                bucket="store-assets"
                label="Hero Banner Image"
                aspectClassName="aspect-[21/9]"
                disabled={!canMutate}
                value={heroImageUrl}
                onChange={setHeroImageUrl}
              />

              <div className="grid gap-4 md:grid-cols-2">
                <FormField label="Hero Headline" required>
                  <Input
                    value={heroTitle}
                    disabled={!canMutate}
                    onChange={(e) => setHeroTitle(e.target.value)}
                  />
                </FormField>
                <FormField label="Hero Description">
                  <Input
                    value={heroDescription}
                    disabled={!canMutate}
                    onChange={(e) => setHeroDescription(e.target.value)}
                  />
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <FormField label="Primary CTA Label" required>
                  <Input
                    value={heroCtaLabel}
                    disabled={!canMutate}
                    onChange={(e) => setHeroCtaLabel(e.target.value)}
                  />
                </FormField>
                <FormField label="Primary CTA Link" required>
                  <Input
                    value={heroCtaHref}
                    disabled={!canMutate}
                    onChange={(e) => setHeroCtaHref(e.target.value)}
                  />
                </FormField>
                <FormField label="Secondary CTA Label">
                  <Input
                    placeholder="Optional"
                    value={heroSecondaryLabel}
                    disabled={!canMutate}
                    onChange={(e) => setHeroSecondaryLabel(e.target.value)}
                  />
                </FormField>
                <FormField label="Secondary CTA Link">
                  <Input
                    placeholder="/about"
                    value={heroSecondaryHref}
                    disabled={!canMutate}
                    onChange={(e) => setHeroSecondaryHref(e.target.value)}
                  />
                </FormField>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-border-subtle">
              <CardTitle>Promotional Campaign Banner</CardTitle>
              <CardDescription>
                Mid-page seasonal campaign block on the storefront homepage.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              <ImageUpload
                bucket="store-assets"
                label="Promotional Banner Image"
                aspectClassName="aspect-[21/9]"
                disabled={!canMutate}
                value={promoImageUrl}
                onChange={setPromoImageUrl}
              />
              <div className="grid gap-4 md:grid-cols-2">
                <FormField label="Promo Title">
                  <Input
                    placeholder="Season Essentials"
                    value={promoTitle}
                    disabled={!canMutate}
                    onChange={(e) => setPromoTitle(e.target.value)}
                  />
                </FormField>
                <FormField label="Promo Description">
                  <Input
                    placeholder="Curated wardrobe staples built to last."
                    value={promoDescription}
                    disabled={!canMutate}
                    onChange={(e) => setPromoDescription(e.target.value)}
                  />
                </FormField>
                <FormField label="Promo CTA Label">
                  <Input
                    placeholder="Explore Edit"
                    value={promoCtaLabel}
                    disabled={!canMutate}
                    onChange={(e) => setPromoCtaLabel(e.target.value)}
                  />
                </FormField>
                <FormField label="Promo CTA Link">
                  <Input
                    placeholder="/shop?featured=true"
                    value={promoCtaHref}
                    disabled={!canMutate}
                    onChange={(e) => setPromoCtaHref(e.target.value)}
                  />
                </FormField>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: BUSINESS CONFIGURATION */}
        <TabsContent value="business" className="space-y-6">
          <Card>
            <CardHeader className="border-b border-border-subtle">
              <CardTitle>Regional, Shipping &amp; Tax Rules</CardTitle>
              <CardDescription>
                Evaluated deterministically by PostgreSQL during checkout pricing calculation.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 pt-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <FormField label="Currency" required>
                  <Select
                    value={currency}
                    disabled={!canMutate}
                    onChange={(e) => setCurrency(e.target.value)}
                    options={CURRENCY_OPTIONS}
                  />
                </FormField>
                <FormField label="Default Country Code" required>
                  <Input
                    value={country}
                    disabled={!canMutate}
                    onChange={(e) => setCountry(e.target.value.toUpperCase())}
                    placeholder="IN"
                  />
                </FormField>
                <FormField label={`Standard Shipping (${currency})`} required>
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={shippingCharge}
                    disabled={!canMutate}
                    onChange={(e) => setShippingCharge(e.target.value)}
                  />
                </FormField>
                <FormField label={`Free Shipping Threshold (${currency})`} required>
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={freeShippingThreshold}
                    disabled={!canMutate}
                    onChange={(e) => setFreeShippingThreshold(e.target.value)}
                  />
                </FormField>
              </div>

              <FormField label="Expected Delivery Copy" required>
                <Input
                  placeholder="3–5 business days"
                  value={expectedDeliveryText}
                  disabled={!canMutate}
                  onChange={(e) => setExpectedDeliveryText(e.target.value)}
                />
              </FormField>

              <div className="space-y-4 rounded-lg border border-border-subtle bg-bg-secondary/50 p-4">
                <Switch
                  checked={taxEnabled}
                  disabled={!canMutate}
                  onCheckedChange={setTaxEnabled}
                  label="Enable Tax Calculation"
                  description="Calculate tax line items on checkout orders."
                />

                {taxEnabled ? (
                  <div className="grid gap-4 sm:grid-cols-3">
                    <FormField label="Tax Label">
                      <Input
                        value={taxLabel}
                        disabled={!canMutate}
                        onChange={(e) => setTaxLabel(e.target.value)}
                        placeholder="GST"
                      />
                    </FormField>
                    <FormField label="Tax Rate (%)">
                      <Input
                        type="number"
                        min="0"
                        max="50"
                        step="0.1"
                        value={taxRatePercent}
                        disabled={!canMutate}
                        onChange={(e) => setTaxRatePercent(e.target.value)}
                      />
                    </FormField>
                    <div className="flex items-end pb-1.5">
                      <Switch
                        checked={taxInclusive}
                        disabled={!canMutate}
                        onCheckedChange={setTaxInclusive}
                        label="Prices are tax-inclusive"
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-border-subtle">
              <CardTitle>Store Policies &amp; About Us</CardTitle>
              <CardDescription>
                Published directly on your storefront policy and brand pages.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-6">
              <FormField label="About Us">
                <Textarea
                  rows={4}
                  value={aboutUs}
                  disabled={!canMutate}
                  onChange={(e) => setAboutUs(e.target.value)}
                />
              </FormField>
              <div className="grid gap-4 md:grid-cols-2">
                <FormField label="Return & Refund Policy">
                  <Textarea
                    rows={4}
                    value={returnPolicy}
                    disabled={!canMutate}
                    onChange={(e) => setReturnPolicy(e.target.value)}
                  />
                </FormField>
                <FormField label="Cancellation Policy">
                  <Textarea
                    rows={4}
                    value={cancellationPolicy}
                    disabled={!canMutate}
                    onChange={(e) => setCancellationPolicy(e.target.value)}
                  />
                </FormField>
                <FormField label="Shipping Policy">
                  <Textarea
                    rows={4}
                    value={shippingPolicy}
                    disabled={!canMutate}
                    onChange={(e) => setShippingPolicy(e.target.value)}
                  />
                </FormField>
                <FormField label="Privacy Policy">
                  <Textarea
                    rows={4}
                    value={privacyPolicy}
                    disabled={!canMutate}
                    onChange={(e) => setPrivacyPolicy(e.target.value)}
                  />
                </FormField>
                <FormField label="Terms & Conditions">
                  <Textarea
                    rows={4}
                    value={termsAndConditions}
                    disabled={!canMutate}
                    onChange={(e) => setTermsAndConditions(e.target.value)}
                  />
                </FormField>
              </div>
            </CardContent>
          </Card>

          {/* FAQ Editor & Social Links */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between border-b border-border-subtle pb-4">
                <div>
                  <CardTitle>Frequently Asked Questions</CardTitle>
                  <CardDescription>Rendered on the storefront /faq page.</CardDescription>
                </div>
                {canMutate ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setFaqItems((prev) => [...prev, { question: "", answer: "" }])
                    }
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                  >
                    Add FAQ
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-4 pt-5">
                {incompleteFaqIndices.size > 0 ? (
                  <Alert
                    variant="warning"
                    title={`${incompleteFaqIndices.size} incomplete FAQ ${
                      incompleteFaqIndices.size === 1 ? "item" : "items"
                    }`}
                    description="Every FAQ item requires both a question and an answer. Complete the highlighted item(s) or remove them before saving."
                  />
                ) : null}

                {faqItems.length === 0 ? (
                  <p className="text-xs text-ink-secondary">No FAQ items added yet.</p>
                ) : (
                  faqItems.map((faq, idx) => {
                    const isIncomplete = incompleteFaqIndices.has(idx);
                    const missingQuestion = isIncomplete && !faq.question.trim();
                    return (
                      <div
                        key={idx}
                        className={
                          isIncomplete
                            ? "space-y-2 rounded-md border border-[#F59E0B] bg-[#FFFBEB]/60 p-3"
                            : "space-y-2 rounded-md border border-border-subtle bg-bg-secondary/50 p-3"
                        }
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink-secondary">
                            Item #{idx + 1}
                          </span>
                          {canMutate ? (
                            <button
                              type="button"
                              aria-label={`Remove FAQ item #${idx + 1}`}
                              onClick={() =>
                                setFaqItems((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-xs text-[#DC2626] hover:underline"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                        <Input
                          inputSize="sm"
                          placeholder="Question"
                          value={faq.question}
                          disabled={!canMutate}
                          onChange={(e) =>
                            setFaqItems((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, question: e.target.value } : item
                              )
                            )
                          }
                        />
                        <Textarea
                          rows={2}
                          placeholder="Answer"
                          value={faq.answer}
                          disabled={!canMutate}
                          onChange={(e) =>
                            setFaqItems((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, answer: e.target.value } : item
                              )
                            )
                          }
                        />
                        {isIncomplete ? (
                          <p role="alert" className="text-[11.5px] font-medium text-[#B45309]">
                            {missingQuestion
                              ? "Question is required — add a question or remove this FAQ item."
                              : "Answer is required — add an answer or remove this FAQ item."}
                          </p>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b border-border-subtle">
                <CardTitle>Social Links</CardTitle>
                <CardDescription>Displayed in your storefront footer.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5 pt-5">
                <FormField label="Instagram URL">
                  <Input
                    placeholder="https://instagram.com/famousfashionhub"
                    value={instagram}
                    disabled={!canMutate}
                    onChange={(e) => setInstagram(e.target.value)}
                  />
                </FormField>
                <FormField label="X / Twitter URL">
                  <Input
                    placeholder="https://x.com/famousfashionhub"
                    value={twitter}
                    disabled={!canMutate}
                    onChange={(e) => setTwitter(e.target.value)}
                  />
                </FormField>
                <FormField label="Facebook URL">
                  <Input
                    placeholder="https://facebook.com/famousfashionhub"
                    value={facebook}
                    disabled={!canMutate}
                    onChange={(e) => setFacebook(e.target.value)}
                  />
                </FormField>
                <FormField label="YouTube URL">
                  <Input
                    placeholder="https://youtube.com/@famousfashionhub"
                    value={youtube}
                    disabled={!canMutate}
                    onChange={(e) => setYoutube(e.target.value)}
                  />
                </FormField>
                <FormField label="LinkedIn URL">
                  <Input
                    placeholder="https://linkedin.com/company/famousfashionhub"
                    value={linkedin}
                    disabled={!canMutate}
                    onChange={(e) => setLinkedin(e.target.value)}
                  />
                </FormField>
                <FormField label="Pinterest URL">
                  <Input
                    placeholder="https://pinterest.com/famousfashionhub"
                    value={pinterest}
                    disabled={!canMutate}
                    onChange={(e) => setPinterest(e.target.value)}
                  />
                </FormField>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 4: PAYMENT SETTINGS */}
        <TabsContent value="payments" className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Checkout Method Toggles */}
            <Card>
              <CardHeader className="border-b border-border-subtle">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-accent" aria-hidden="true" />
                  <CardTitle>Storefront Checkout Methods</CardTitle>
                </div>
                <CardDescription>
                  Control which payment methods shoppers can choose at checkout.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5 pt-6">
                <Switch
                  checked={codEnabled}
                  disabled={!canMutate}
                  onCheckedChange={setCodEnabled}
                  label="Cash on Delivery (COD)"
                  description="Allow customers to choose COD at checkout (with optional mandatory upfront online advance)."
                />

                {codEnabled ? (
                  <div className="space-y-4 rounded-xl border border-border-subtle bg-bg-secondary/65 p-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        label={`COD Minimum Advance Payment (${currency})`}
                        hint="Minimum upfront online payment required via Razorpay to confirm COD orders (default ₹150). Set to 0 for zero-advance COD."
                      >
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          placeholder="150"
                          value={codMinAdvanceAmount}
                          disabled={!canMutate}
                          onChange={(e) => setCodMinAdvanceAmount(e.target.value)}
                        />
                      </FormField>

                      <FormField
                        label={`COD Maximum Order Amount (${currency})`}
                        hint="Optional ceiling for COD orders. Leave empty for no limit."
                      >
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          placeholder="50000"
                          value={codMaxAmount}
                          disabled={!canMutate}
                          onChange={(e) => setCodMaxAmount(e.target.value)}
                        />
                      </FormField>
                    </div>

                    {Number(codMinAdvanceAmount || 0) > 0 ? (
                      <div className="rounded-lg border border-accent/20 bg-accent-soft/60 px-3.5 py-2.5 text-xs text-ink-primary">
                        <span className="font-semibold text-accent">Partial COD Active:</span>{" "}
                        Customers choosing COD must pay at least{" "}
                        <strong className="tabular-nums">
                          {formatCurrency(Number(codMinAdvanceAmount || 0), currency)}
                        </strong>{" "}
                        upfront online via Razorpay and pay the remaining balance upon delivery.
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="border-t border-border-subtle pt-4">
                  <Switch
                    checked={onlineEnabled}
                    disabled={!canMutate}
                    onCheckedChange={(checked) => {
                      setOnlineEnabled(checked);
                      setRazorpayEnabled(checked);
                    }}
                    label="Online Payments (Razorpay)"
                    description="Requires Razorpay server API credentials to be configured in your deployment environment."
                  />
                </div>
              </CardContent>
            </Card>

            {/* Read-Only Server Gateway & Integration Status Card */}
            <Card>
              <CardHeader className="border-b border-border-subtle">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-accent" aria-hidden="true" />
                  <CardTitle>Server Integration Status (Read-Only)</CardTitle>
                </div>
                <CardDescription>
                  API secrets are strictly read from server environment variables and are NEVER
                  stored inside PostgreSQL store settings.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-6">
                <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle">
                  <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <div>
                      <p className="text-sm font-medium text-ink-primary">Razorpay API Keys</p>
                      <p className="text-xs text-ink-secondary">
                        Managed securely via server environment variables
                      </p>
                    </div>
                    <Badge
                      variant={integrations.razorpayConfigured ? "success" : "warning"}
                      size="sm"
                    >
                      {integrations.razorpayConfigured ? (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Configured
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <XCircle className="h-3 w-3" /> Not Configured
                        </span>
                      )}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <div>
                      <p className="text-sm font-medium text-ink-primary">
                        Razorpay Webhook Verification
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Server-side HMAC webhook signing verification
                      </p>
                    </div>
                    <Badge
                      variant={integrations.razorpayWebhookConfigured ? "success" : "warning"}
                      size="sm"
                    >
                      {integrations.razorpayWebhookConfigured ? (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Configured
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <XCircle className="h-3 w-3" /> Not Configured
                        </span>
                      )}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <div>
                        <p className="flex items-center gap-1.5 text-sm font-medium text-ink-primary">
                          <Mail className="h-3.5 w-3.5 text-ink-secondary" />
                          Transactional Email Notifications
                        </p>
                        <p className="text-xs text-ink-secondary">
                          Server email provider credentials and sender address
                        </p>
                      </div>
                    </div>
                    <Badge
                      variant={integrations.emailConfigured ? "success" : "secondary"}
                      size="sm"
                    >
                      {integrations.emailConfigured ? (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Configured
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <XCircle className="h-3 w-3" /> Not Configured
                        </span>
                      )}
                    </Badge>
                  </div>
                </div>

                {!integrations.razorpayConfigured &&
                (onlineEnabled || (codEnabled && Number(codMinAdvanceAmount || 0) > 0)) ? (
                  <Alert
                    variant="warning"
                    title="Razorpay server keys required for online & Partial COD advance capture"
                    description="Configure your server-side Razorpay API credentials in your deployment environment to accept full online payments and upfront Partial COD advance deposits."
                  />
                ) : null}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {canMutate ? (
        <div className="flex justify-end border-t border-border-subtle pt-4">
          <Button type="submit" loading={saving} leftIcon={<Save className="h-4 w-4" />}>
            Save Store Settings
          </Button>
        </div>
      ) : null}
    </form>
  );
}
