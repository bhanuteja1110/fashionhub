/**
 * International mobile phone normalization, validation, and display formatting.
 * Defaults to India (+91) while supporting E.164 international mobile numbers
 * required by Supabase Phone OTP authentication.
 */

export interface CountryCallingCodeOption {
  code: string;
  dialCode: string;
  label: string;
  shortLabel: string;
  placeholder: string;
  minDigits: number;
  maxDigits: number;
}

export const DEFAULT_COUNTRY_DIAL_CODE = "+91" as const;

export const COUNTRY_CALLING_CODES: readonly CountryCallingCodeOption[] = [
  {
    code: "IN",
    dialCode: "+91",
    label: "India (+91)",
    shortLabel: "IN +91",
    placeholder: "98765 43210",
    minDigits: 10,
    maxDigits: 10,
  },
  {
    code: "US",
    dialCode: "+1",
    label: "US / Canada (+1)",
    shortLabel: "US +1",
    placeholder: "415 555 2671",
    minDigits: 10,
    maxDigits: 10,
  },
  {
    code: "GB",
    dialCode: "+44",
    label: "United Kingdom (+44)",
    shortLabel: "UK +44",
    placeholder: "7700 900077",
    minDigits: 10,
    maxDigits: 10,
  },
  {
    code: "AE",
    dialCode: "+971",
    label: "UAE (+971)",
    shortLabel: "AE +971",
    placeholder: "50 123 4567",
    minDigits: 9,
    maxDigits: 9,
  },
  {
    code: "SG",
    dialCode: "+65",
    label: "Singapore (+65)",
    shortLabel: "SG +65",
    placeholder: "8123 4567",
    minDigits: 8,
    maxDigits: 8,
  },
  {
    code: "AU",
    dialCode: "+61",
    label: "Australia (+61)",
    shortLabel: "AU +61",
    placeholder: "412 345 678",
    minDigits: 9,
    maxDigits: 9,
  },
  {
    code: "DE",
    dialCode: "+49",
    label: "Germany (+49)",
    shortLabel: "DE +49",
    placeholder: "151 23456789",
    minDigits: 10,
    maxDigits: 11,
  },
  {
    code: "FR",
    dialCode: "+33",
    label: "France (+33)",
    shortLabel: "FR +33",
    placeholder: "6 12 34 56 78",
    minDigits: 9,
    maxDigits: 9,
  },
  {
    code: "OTHER",
    dialCode: "",
    label: "Other (+code)",
    shortLabel: "Other",
    placeholder: "+60 12 345 6789",
    minDigits: 7,
    maxDigits: 15,
  },
] as const;

export const E164_PHONE_REGEX = /^\+[1-9]\d{6,14}$/;
export const INDIA_E164_PHONE_REGEX = /^\+91\d{10}$/;

/**
 * Ensures a phone string stored without a leading `+` (such as Supabase's
 * `auth.users.phone` column) is normalized to `+` E.164 format.
 */
export function ensureE164Prefix(phone: string | null | undefined): string {
  const trimmed = (phone ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("+")) {
    const digits = trimmed.slice(1).replace(/\D/g, "");
    return digits ? `+${digits}` : "";
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length >= 7 && digits.length <= 15) {
    return `+${digits}`;
  }
  return trimmed;
}

/**
 * Normalizes a user-entered mobile number and selected country dial code into
 * canonical E.164 format (e.g., `+919876543210`).
 */
export function normalizePhoneToE164(
  rawPhone: string,
  dialCode: string = DEFAULT_COUNTRY_DIAL_CODE
): string {
  const trimmed = rawPhone.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("+")) {
    const digits = trimmed.slice(1).replace(/\D/g, "");
    return digits ? `+${digits}` : "";
  }

  if (trimmed.startsWith("00")) {
    const digits = trimmed.slice(2).replace(/\D/g, "");
    return digits ? `+${digits}` : "";
  }

  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";

  const cleanDial = dialCode.trim();
  if (!cleanDial) {
    return `+${digits}`;
  }

  const normalizedDial = cleanDial.startsWith("+")
    ? `+${cleanDial.slice(1).replace(/\D/g, "")}`
    : `+${cleanDial.replace(/\D/g, "")}`;

  if (normalizedDial === "+91") {
    // Strip trunk prefix `0` (e.g., 09876543210 -> 9876543210)
    if (digits.length === 11 && digits.startsWith("0")) {
      digits = digits.slice(1);
    }
    // Avoid duplicating 91 if user pasted 919876543210 without `+`
    if (digits.length === 12 && digits.startsWith("91")) {
      return `+${digits}`;
    }
  }

  return `${normalizedDial}${digits}`;
}

export function isValidE164Phone(phone: string): boolean {
  if (!E164_PHONE_REGEX.test(phone)) {
    return false;
  }
  if (phone.startsWith("+91")) {
    return INDIA_E164_PHONE_REGEX.test(phone);
  }
  return true;
}

export function validatePhoneWithCountryCode(
  rawPhone: string,
  dialCode: string = DEFAULT_COUNTRY_DIAL_CODE
): { valid: true; e164: string } | { valid: false; message: string } {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { valid: false, message: "Enter your mobile number." };
  }

  if (!dialCode.trim() && !trimmed.startsWith("+") && !trimmed.startsWith("00")) {
    return {
      valid: false,
      message: "Include your country code starting with '+' (for example, +60123456789).",
    };
  }

  const e164 = normalizePhoneToE164(trimmed, dialCode);
  if (!e164 || !E164_PHONE_REGEX.test(e164)) {
    return {
      valid: false,
      message:
        dialCode.trim() === "+91"
          ? "Enter a valid 10-digit Indian mobile number."
          : "Enter a valid mobile number in international format.",
    };
  }

  if (e164.startsWith("+91") && !INDIA_E164_PHONE_REGEX.test(e164)) {
    return {
      valid: false,
      message: "Enter a valid 10-digit Indian mobile number.",
    };
  }

  const cleanDial = dialCode.trim();
  if (cleanDial && !trimmed.startsWith("+") && !trimmed.startsWith("00")) {
    const country = COUNTRY_CALLING_CODES.find((c) => c.dialCode === cleanDial);
    if (country && e164.startsWith(country.dialCode)) {
      const localDigits = e164.slice(country.dialCode.length);
      if (localDigits.length < country.minDigits || localDigits.length > country.maxDigits) {
        return {
          valid: false,
          message:
            country.minDigits === country.maxDigits
              ? `Enter a valid ${country.minDigits}-digit mobile number for ${country.label}.`
              : `Enter a valid ${country.minDigits}-${country.maxDigits} digit mobile number for ${country.label}.`,
        };
      }
    }
  }

  return { valid: true, e164 };
}

/**
 * Formats an E.164 (or bare-digit Supabase auth) phone number for clean UI display.
 */
export function formatPhoneForDisplay(phone: string | null | undefined): string {
  const e164 = ensureE164Prefix(phone);
  if (!e164) return "";

  const indiaMatch = e164.match(/^\+91(\d{5})(\d{5})$/);
  if (indiaMatch) {
    return `+91 ${indiaMatch[1]} ${indiaMatch[2]}`;
  }

  const northAmericaMatch = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (northAmericaMatch) {
    return `+1 (${northAmericaMatch[1]}) ${northAmericaMatch[2]}-${northAmericaMatch[3]}`;
  }

  return e164;
}

/**
 * Formats a contact number into clean E.164 format for Razorpay Checkout prefill
 * (e.g., `+919876543210` for standard 10-digit Indian mobile numbers).
 */
export function formatPhoneForRazorpay(phone: string | null | undefined): string {
  const normalized = normalizePhoneToE164(phone ?? "", DEFAULT_COUNTRY_DIAL_CODE);
  if (E164_PHONE_REGEX.test(normalized)) {
    return normalized;
  }
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? `+${digits}` : "";
}
