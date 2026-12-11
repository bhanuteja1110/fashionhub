import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { getStoreUrl, isSupabaseConfigured } from "@spread/shared";
import { StorefrontProviders } from "@/components/providers";
import { SetupBanner } from "@/components/setup-banner";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  getActiveCategories,
  getStoreSettings,
  getUserCart,
  getUserWishlistIds,
} from "@/lib/storefront-data";
import { getCurrentUser } from "@/lib/supabase-helpers";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getStoreSettings();
  const storeName = settings.store_name || "SPREAD";
  const description =
    settings.description || "Everything you love. One place.";
  const storeUrl = getStoreUrl();

  return {
    metadataBase: new URL(storeUrl),
    title: {
      default: `${storeName} — Everything you love. One place.`,
      template: `%s | ${storeName}`,
    },
    description,
    openGraph: {
      type: "website",
      siteName: storeName,
      title: `${storeName} — Everything you love. One place.`,
      description,
      url: storeUrl,
    },
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const configured = isSupabaseConfigured();
  const [settings, categories, user] = await Promise.all([
    getStoreSettings(),
    getActiveCategories(),
    configured ? getCurrentUser() : Promise.resolve(null),
  ]);

  const [initialCartItems, initialWishlistIds] = user
    ? await Promise.all([getUserCart(user.id), getUserWishlistIds(user.id)])
    : [[], []];

  const accentStyle =
    settings.accent_color && /^#[0-9A-Fa-f]{6}$/.test(settings.accent_color)
      ? ({ "--accent": settings.accent_color } as React.CSSProperties)
      : undefined;

  return (
    <html lang="en" className={inter.variable} style={accentStyle}>
      <body className="min-h-screen bg-bg-primary font-sans text-ink-primary antialiased">
        <StorefrontProviders
          initialCartItems={initialCartItems}
          initialWishlistIds={initialWishlistIds}
          initialIsAuthenticated={Boolean(user)}
          currency={settings.currency || "INR"}
        >
          <div className="flex min-h-screen flex-col">
            <SiteHeader settings={settings} categories={categories} />
            {!configured ? <SetupBanner /> : null}
            <main className="flex-1">{children}</main>
            <SiteFooter settings={settings} categories={categories} />
          </div>
        </StorefrontProviders>
      </body>
    </html>
  );
}
