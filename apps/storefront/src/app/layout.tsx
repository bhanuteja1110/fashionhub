import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import {
  Barlow_Condensed,
  Inter,
  Playfair_Display,
  Plus_Jakarta_Sans,
  Space_Mono,
} from "next/font/google";
import { getStoreUrl, isSupabaseConfigured } from "@spread/shared";
import { StorefrontProviders } from "@/components/providers";
import { SetupBanner } from "@/components/setup-banner";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  getActiveCategories,
  getStoreSettings,
} from "@/lib/storefront-data";
import "@spread/ui/styles.css";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-inter",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
  variable: "--font-display",
});

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["700"],
  display: "swap",
  variable: "--font-editorial",
});

const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  weight: ["600"],
  style: ["italic"],
  display: "swap",
  preload: false,
  variable: "--font-serif",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
  preload: false,
  variable: "--font-mono",
});

function buildAccentStyle(
  accentColor?: string | null
): React.CSSProperties | undefined {
  if (!accentColor || !/^#[0-9A-Fa-f]{6}$/.test(accentColor)) {
    return undefined;
  }

  const r = parseInt(accentColor.slice(1, 3), 16);
  const g = parseInt(accentColor.slice(3, 5), 16);
  const b = parseInt(accentColor.slice(5, 7), 16);

  const hoverR = Math.round(r * 0.84);
  const hoverG = Math.round(g * 0.84);
  const hoverB = Math.round(b * 0.84);

  const softR = Math.round(r * 0.08 + 255 * 0.92);
  const softG = Math.round(g * 0.08 + 255 * 0.92);
  const softB = Math.round(b * 0.08 + 255 * 0.92);

  return {
    "--accent": accentColor,
    "--accent-rgb": `${r} ${g} ${b}`,
    "--accent-hover": "color-mix(in srgb, var(--accent) 84%, black)",
    "--accent-hover-rgb": `${hoverR} ${hoverG} ${hoverB}`,
    "--accent-soft": "color-mix(in srgb, var(--accent) 8%, white)",
    "--accent-soft-rgb": `${softR} ${softG} ${softB}`,
  } as React.CSSProperties;
}

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getStoreSettings();
  const storeName = settings.store_name || "Famous Fashion Hub";
  const description =
    settings.description ||
    "Premium menswear and curated everyday wardrobe essentials.";
  const storeUrl = getStoreUrl();

  return {
    metadataBase: new URL(storeUrl),
    alternates: {
      canonical: "./",
    },
    title: {
      default: `${storeName} — Premium Menswear`,
      template: `%s | ${storeName}`,
    },
    description,
    openGraph: {
      type: "website",
      siteName: storeName,
      title: `${storeName} — Premium Menswear`,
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
  const [settings, categories] = await Promise.all([
    getStoreSettings(),
    getActiveCategories(),
  ]);

  const accentStyle = buildAccentStyle(settings.accent_color);

  return (
    <html
      lang="en"
      className={`${inter.variable} ${plusJakartaSans.variable} ${barlowCondensed.variable} ${playfairDisplay.variable} ${spaceMono.variable}`}
      style={accentStyle}
    >
      <body className="min-h-screen bg-bg-primary font-sans text-ink-primary antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:inline-flex focus:items-center focus:rounded-md focus:bg-accent focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-white focus:shadow-elevated focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2"
        >
          Skip to main content
        </a>
        <StorefrontProviders currency={settings.currency || "INR"}>
          <div className="flex min-h-screen flex-col">
            <SiteHeader settings={settings} categories={categories} />
            {!configured ? <SetupBanner /> : null}
            <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
              {children}
            </main>
            <SiteFooter settings={settings} categories={categories} />
          </div>
        </StorefrontProviders>
        {process.env.VERCEL === "1" ? <Analytics /> : null}
      </body>
    </html>
  );
}
