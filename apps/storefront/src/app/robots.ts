import type { MetadataRoute } from "next";
import { getStoreUrl } from "@spread/shared";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getStoreUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/shop", "/category/", "/product/", "/about", "/contact", "/faq", "/policies/"],
        disallow: [
          "/account",
          "/account/",
          "/checkout",
          "/cart",
          "/order-confirmation/",
          "/login",
          "/register",
          "/forgot-password",
          "/reset-password",
          "/api/",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
