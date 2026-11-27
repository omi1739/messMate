/**
 * Plain data shared by both server and client code.
 *
 * These live apart from `src/lib/validators.js` on purpose: the validators
 * import Zod, and client components that need a label or an option list must
 * not drag the validation library into the browser bundle.
 */

export const MEMBER_STATUSES = ["ACTIVE", "INACTIVE", "ARCHIVED"];

export const MEMBER_STATUS_LABELS = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  ARCHIVED: "Archived",
};

/** One-line explanation shown next to each status option. */
export const MEMBER_STATUS_HINTS = {
  ACTIVE: "Pays seat rent and shares utilities.",
  INACTIVE: "Still eats, but is not charged rent or utilities.",
  ARCHIVED: "Left the mess. Keeps their history, pays nothing.",
};

export const EXPENSE_CATEGORIES = [
  "BAZAR",
  "CLEANING",
  "KITCHEN",
  "GAS_CYLINDER",
  "MAINTENANCE",
  "FURNITURE",
  "OTHER",
];

export const EXPENSE_CATEGORY_LABELS = {
  BAZAR: "Bazar / Groceries",
  CLEANING: "Cleaning",
  KITCHEN: "Kitchen",
  GAS_CYLINDER: "Gas cylinder",
  MAINTENANCE: "Maintenance",
  FURNITURE: "Furniture",
  OTHER: "Other",
};

/** Bazar is the only category that is *not* split evenly — it drives the rate. */
export const NON_SHARED_EQUALLY = "BAZAR";

export const CURRENCIES = ["BDT", "USD", "EUR", "GBP", "INR", "PKR", "AED"];

export const DEFAULT_TIMEZONE = "Asia/Dhaka";

export const TIMEZONES = [
  { value: "Asia/Dhaka", label: "Asia/Dhaka (UTC+6)" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (UTC+5:30)" },
  { value: "Asia/Karachi", label: "Asia/Karachi (UTC+5)" },
  { value: "Asia/Dubai", label: "Asia/Dubai (UTC+4)" },
  { value: "Asia/Kuala_Lumpur", label: "Asia/Kuala Lumpur (UTC+8)" },
  { value: "Europe/London", label: "Europe/London" },
  { value: "America/New_York", label: "America/New York" },
  { value: "UTC", label: "UTC" },
];

export const PAYMENT_METHODS = ["CASH", "BKASH", "NAGAD", "BANK", "OTHER"];

export const PAYMENT_METHOD_LABELS = {
  CASH: "Cash",
  BKASH: "bKash",
  NAGAD: "Nagad",
  BANK: "Bank transfer",
  OTHER: "Other",
};

export const UTILITY_FIELDS = [
  { key: "water", label: "Water" },
  { key: "electricity", label: "Electricity" },
  { key: "gas", label: "Gas" },
  { key: "wifi", label: "Internet" },
  { key: "other", label: "Other utilities" },
];

/** Badge tone per member status, so the colour rule lives in one place. */
export const MEMBER_STATUS_TONE = {
  ACTIVE: "success",
  INACTIVE: "warning",
  ARCHIVED: "neutral",
};
