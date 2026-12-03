import type { ClarificationCategory } from "@/lib/clarifications-types";

/**
 * Validates GS1 GTIN / EAN-8 / UPC-A (12) / EAN-13 / GTIN-14 check digit (Mod 10).
 */
export function checkGs1BarcodeDigits(rawInput: string): {
  detectedDigits: string | null;
  formatLabel: string | null;
  isValidFormat: boolean;
  isCheckDigitValid: boolean;
  message: string;
} {
  const compact = rawInput.replace(/[\s-]+/g, "");
  if (!/^\d+$/.test(compact)) {
    return {
      detectedDigits: null,
      formatLabel: null,
      isValidFormat: false,
      isCheckDigitValid: false,
      message:
        "Answer does not contain a numeric GTIN/EAN/UPC barcode string; flag for manual prepress check.",
    };
  }

  const formatMap: Record<number, string> = {
    8: "EAN-8",
    12: "UPC-A (GTIN-12)",
    13: "EAN-13 (GTIN-13)",
    14: "GTIN-14",
  };
  const formatLabel = formatMap[compact.length] ?? null;
  if (!formatLabel) {
    return {
      detectedDigits: compact,
      formatLabel: null,
      isValidFormat: false,
      isCheckDigitValid: false,
      message: `Barcode length is ${compact.length} digits (expected 8, 12, 13, or 14 digits for GS1 GTIN). Requires verification.`,
    };
  }

  // GS1 Mod-10 check digit calculation (from right-to-left excluding check digit)
  const digits = compact.split("").map((d) => Number.parseInt(d, 10));
  const checkDigit = digits[digits.length - 1];
  let sum = 0;
  for (let i = digits.length - 2, pos = 1; i >= 0; i--, pos++) {
    sum += digits[i] * (pos % 2 === 1 ? 3 : 1);
  }
  const expected = (10 - (sum % 10)) % 10;
  const validCheck = checkDigit === expected;

  return {
    detectedDigits: compact,
    formatLabel,
    isValidFormat: true,
    isCheckDigitValid: validCheck,
    message: validCheck
      ? `${formatLabel} format and Mod-10 check digit are mathematically valid — official GS1 assignment still requires human verification.`
      : `${formatLabel} Mod-10 check digit mismatch (expected ${expected}, found ${checkDigit}). Verify digits with GS1 team.`,
  };
}

export function runDeterministicAnswerChecks(params: {
  category: ClarificationCategory;
  questionText: string;
  submittedAnswer: string;
  answerUnavailable: boolean;
}): {
  formatChecks: string[];
  hasHardWarning: boolean;
} {
  const formatChecks: string[] = [];
  let hasHardWarning = false;

  if (params.answerUnavailable) {
    formatChecks.push(
      "Marked unavailable by reviewer — dependent artwork changes remain unverified.",
    );
    return { formatChecks, hasHardWarning: true };
  }

  const trimmed = params.submittedAnswer.trim();
  if (!trimmed) {
    formatChecks.push("Answer is empty.");
    return { formatChecks, hasHardWarning: true };
  }

  const isBarcodeQuestion =
    params.category === "Barcode & Production" &&
    /\b(barcode|gtin|ean|upc)\b/i.test(params.questionText);

  if (isBarcodeQuestion) {
    const mentionsLeaveBlank = /\b(blank|pending|tbd|not\s+available|wait)\b/i.test(
      trimmed,
    );
    if (mentionsLeaveBlank) {
      formatChecks.push(
        "Reviewer instructed to leave barcode blank/pending; verify GS1 issuance before final print release.",
      );
      hasHardWarning = true;
    } else if (/\d/.test(trimmed)) {
      const barcodeCheck = checkGs1BarcodeDigits(trimmed);
      formatChecks.push(barcodeCheck.message);
      if (!barcodeCheck.isValidFormat || !barcodeCheck.isCheckDigitValid) {
        hasHardWarning = true;
      }
    }
  }

  return { formatChecks, hasHardWarning };
}
