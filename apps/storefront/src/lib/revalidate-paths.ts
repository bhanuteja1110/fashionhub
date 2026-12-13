export const STOREFRONT_REVALIDATE_PATHS = {
  home: "/",
  shop: "/shop",
  about: "/about",
  contact: "/contact",
  faq: "/faq",
  category: (slug: string) => `/category/${slug}`,
  product: (slug: string) => `/product/${slug}`,
  policy: (slug: string) => `/policies/${slug}`,
} as const;

export const STATIC_STOREFRONT_PATHS = [
  "/",
  "/shop",
  "/about",
  "/contact",
  "/faq",
  "/policies/privacy",
  "/policies/terms",
  "/policies/shipping",
  "/policies/cancellations",
] as const;
