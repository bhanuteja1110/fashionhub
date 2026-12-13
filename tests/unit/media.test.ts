import { describe, expect, it } from "vitest";
import {
  extractDistinctColors,
  getGalleryImagesForColor,
  getVariantColorValue,
  isColorAttributeKey,
  normalizeColorKey,
  resolveColorSwatchHex,
  resolveImageForColor,
} from "@spread/shared";

const SAMPLE_IMAGES = [
  {
    image_url: "https://cdn.example.com/black-1.jpg",
    alt_text: "Shirt Black Front",
    color: "Black",
    is_primary: true,
    display_order: 0,
  },
  {
    image_url: "https://cdn.example.com/black-2.jpg",
    alt_text: "Shirt Black Back",
    color: "Black",
    is_primary: false,
    display_order: 1,
  },
  {
    image_url: "https://cdn.example.com/navy-1.jpg",
    alt_text: "Shirt Navy Front",
    color: "Navy",
    is_primary: false,
    display_order: 2,
  },
  {
    image_url: "https://cdn.example.com/general-fit.jpg",
    alt_text: "Fabric Detail",
    color: null,
    is_primary: false,
    display_order: 3,
  },
];

describe("Color-linked product image helpers", () => {
  it("detects Color and Colour attribute keys case-insensitively", () => {
    expect(isColorAttributeKey("Color")).toBe(true);
    expect(isColorAttributeKey("  colour ")).toBe(true);
    expect(isColorAttributeKey("Size")).toBe(false);

    expect(getVariantColorValue({ Size: "M", Color: " Navy " })).toBe("Navy");
    expect(getVariantColorValue({ Size: "L", Colour: "Olive Green" })).toBe("Olive Green");
    expect(getVariantColorValue({ Size: "S" })).toBeNull();
    expect(normalizeColorKey("  Obsidian Black ")).toBe("obsidian black");
    expect(normalizeColorKey("   ")).toBeNull();
  });

  it("extracts distinct colours from option groups and variants without case duplicates", () => {
    const colors = extractDistinctColors(
      [
        { attributes: { Size: "S", Color: "black" } },
        { attributes: { Size: "M", Color: "Navy" } },
        { attributes: { Size: "L", Colour: "Olive" } },
      ],
      [
        { name: "Size", values: ["S", "M", "L"] },
        { name: "Color", values: ["Black", "White"] },
      ]
    );

    expect(colors).toEqual(["Black", "White", "Navy", "Olive"]);
  });

  it("resolves the best image URL for a selected colour with graceful fallback", () => {
    expect(
      resolveImageForColor(SAMPLE_IMAGES, "navy", "https://cdn.example.com/black-1.jpg")
    ).toBe("https://cdn.example.com/navy-1.jpg");

    expect(
      resolveImageForColor(SAMPLE_IMAGES, "BLACK", "https://cdn.example.com/fallback.jpg")
    ).toBe("https://cdn.example.com/black-1.jpg");

    // Unlinked colour falls back cleanly to product primary/main image
    expect(
      resolveImageForColor(SAMPLE_IMAGES, "Red", "https://cdn.example.com/black-1.jpg")
    ).toBe("https://cdn.example.com/black-1.jpg");
  });

  it("filters gallery to selected colour photos first followed by unassigned general photos", () => {
    const navyGallery = getGalleryImagesForColor(
      SAMPLE_IMAGES,
      "Navy",
      "https://cdn.example.com/black-1.jpg",
      "Oxford Shirt"
    );
    expect(navyGallery.map((g) => g.url)).toEqual([
      "https://cdn.example.com/navy-1.jpg",
      "https://cdn.example.com/general-fit.jpg",
    ]);

    const blackGallery = getGalleryImagesForColor(
      SAMPLE_IMAGES,
      "Black",
      "https://cdn.example.com/black-1.jpg",
      "Oxford Shirt"
    );
    expect(blackGallery.map((g) => g.url)).toEqual([
      "https://cdn.example.com/black-1.jpg",
      "https://cdn.example.com/black-2.jpg",
      "https://cdn.example.com/general-fit.jpg",
    ]);

    // When a colour has no linked photos yet, falls back to full gallery so it's never empty
    const unlinkedGallery = getGalleryImagesForColor(
      SAMPLE_IMAGES,
      "Crimson",
      "https://cdn.example.com/black-1.jpg",
      "Oxford Shirt"
    );
    expect(unlinkedGallery.map((g) => g.url)).toEqual([
      "https://cdn.example.com/black-1.jpg",
      "https://cdn.example.com/black-2.jpg",
      "https://cdn.example.com/navy-1.jpg",
      "https://cdn.example.com/general-fit.jpg",
    ]);
  });

  it("maps known fashion colour names and compound names to swatch hex codes", () => {
    expect(resolveColorSwatchHex("Black")).toBe("#111318");
    expect(resolveColorSwatchHex("Royal Blue")).toBe("#2563EB");
    expect(resolveColorSwatchHex("Midnight Navy")).toBe("#1E3A5F");
    expect(resolveColorSwatchHex("#FF00AA")).toBe("#ff00aa");
    expect(resolveColorSwatchHex("Unicorn Sparkle")).toBeNull();
  });
});
