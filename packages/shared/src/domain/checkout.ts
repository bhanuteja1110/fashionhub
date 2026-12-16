/**
 * Multi-step checkout validation, Indian mobile & PIN verification, and
 * structured address composition helpers shared across client and server.
 */

export const INDIA_PIN_CODE_REGEX = /^[1-9]\d{5}$/;
export const INDIA_MOBILE_LOCAL_REGEX = /^[6-9]\d{9}$/;
export const CHECKOUT_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const DEFAULT_CHECKOUT_STATE = "Telangana";

/**
 * All 28 Indian States and 8 Union Territories (sorted alphabetically) for
 * delivery address selection.
 */
export const INDIAN_STATES_AND_UTS: readonly string[] = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const;

export function isSendableCustomerEmail(email: string | null | undefined): boolean {
  const trimmed = (email ?? "").trim().toLowerCase();
  if (!trimmed || !CHECKOUT_EMAIL_REGEX.test(trimmed)) {
    return false;
  }
  return (
    !trimmed.endsWith("@guest.internal") &&
    !trimmed.endsWith(".guest.internal") &&
    !trimmed.endsWith(".internal") &&
    !trimmed.endsWith(".local")
  );
}

const ALLOWED_PHONE_CHARS_REGEX = /^[+\d\s\-()]+$/;

export function isIndiaCountry(country: string | null | undefined): boolean {
  const normalized = (country ?? "").trim().toLowerCase();
  return (
    normalized === "" ||
    normalized === "india" ||
    normalized === "in" ||
    normalized === "bharat"
  );
}

/**
 * Validates and normalizes an Indian mobile number (`+91`, `0`, or 10 digits)
 * requiring a valid 10-digit subscriber number starting with 6, 7, 8, or 9.
 */
export function validateIndianMobileNumber(
  rawPhone: string
): { valid: true; normalized: string; display: string } | { valid: false; message: string } {
  const trimmed = (rawPhone ?? "").trim();
  if (!trimmed) {
    return { valid: false, message: "Enter your 10-digit mobile number." };
  }

  if (!ALLOWED_PHONE_CHARS_REGEX.test(trimmed)) {
    return {
      valid: false,
      message: "Mobile number may only contain digits, spaces, '+', or hyphens.",
    };
  }

  if (trimmed.startsWith("+") && !trimmed.startsWith("+91")) {
    return {
      valid: false,
      message: "Enter a valid 10-digit Indian mobile number (+91).",
    };
  }

  let digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+91")) {
    digits = digits.slice(2);
  } else if (trimmed.startsWith("0091") && digits.length >= 12) {
    digits = digits.slice(4);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  if (!INDIA_MOBILE_LOCAL_REGEX.test(digits)) {
    return {
      valid: false,
      message:
        "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.",
    };
  }

  return {
    valid: true,
    normalized: `+91${digits}`,
    display: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`,
  };
}

/**
 * Validates a 6-digit Indian PIN code (first digit 1-9, total 6 digits).
 */
export function validateIndianPinCode(
  rawPin: string
): { valid: true; normalized: string } | { valid: false; message: string } {
  const cleaned = (rawPin ?? "").trim().replace(/\s+/g, "");
  if (!cleaned) {
    return { valid: false, message: "Enter your 6-digit PIN code." };
  }

  if (!INDIA_PIN_CODE_REGEX.test(cleaned)) {
    return {
      valid: false,
      message: "Enter a valid 6-digit Indian PIN code (for example, 560038).",
    };
  }

  return { valid: true, normalized: cleaned };
}

/**
 * Composes structured House / Flat / Building Number and Street / Area into
 * the single `address_line_1` database column while remaining cleanly reversible.
 */
export function composeStreetAddressLine1(
  houseNumber: string,
  streetArea: string
): string {
  const house = (houseNumber ?? "").trim().replace(/,+$/, "").trim();
  const street = (streetArea ?? "").trim().replace(/^,+/, "").trim();
  if (house && street) {
    return `${house}, ${street}`;
  }
  return house || street;
}

/**
 * Splits a persisted `address_line_1` string back into House / Flat / Building
 * Number and Street / Area for step-form prefill and editing.
 */
export function splitStreetAddressLine1(addressLine1: string): {
  houseNumber: string;
  streetArea: string;
} {
  const trimmed = (addressLine1 ?? "").trim();
  if (!trimmed) {
    return { houseNumber: "", streetArea: "" };
  }

  const commaIndex = trimmed.indexOf(",");
  if (commaIndex > 0) {
    const houseNumber = trimmed.slice(0, commaIndex).trim();
    const streetArea = trimmed.slice(commaIndex + 1).trim();
    if (houseNumber && streetArea) {
      return { houseNumber, streetArea };
    }
  }

  return { houseNumber: "", streetArea: trimmed };
}
