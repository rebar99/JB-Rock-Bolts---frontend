import { fmtDateIST, fmtDateTimeIST, fmtDateTimeDMY } from "./timezone";

// Rounds to 2 decimal places (nearest paisa), guarding against
// floating-point drift from repeated arithmetic (e.g. 0.1 + 0.2). Use this
// anywhere a monetary amount is computed client-side, instead of
// Math.round(), which truncates to a whole number and destroys decimals.
export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const inr = (n) => {
    const val = Number(n) || 0;
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(val);
};

// All callers of fmtDate / fmtDateTime automatically get IST output.
export const fmtDate     = fmtDateIST;
export const fmtDateTime = fmtDateTimeIST;
export const fmtDateTimeDMYIST = fmtDateTimeDMY;

/**
 * Format a person's full name into short initials for Approval/Status displays:
 * - "Deepika Rajput" -> "DR"
 * - "Savita Chaudhary" -> "SC"
 * - "Deepika" (single name) -> "Deepika"
 * Supports comma-separated multiple names.
 */
export const formatShortName = (name) => {
    if (!name) return "";
    return String(name)
        .split(",")
        .map((part) => {
            const words = part.trim().split(/\s+/).filter(Boolean);
            if (words.length === 0) return "";
            if (words.length === 1) return words[0];
            return (words[0][0] + words[words.length - 1][0]).toUpperCase();
        })
        .filter(Boolean)
        .join(", ");
};
