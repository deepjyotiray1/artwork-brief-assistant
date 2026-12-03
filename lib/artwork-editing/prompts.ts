import type { z } from "zod";
import type { GenerateEditPlanRequestSchema } from "@/lib/artwork-editing-schemas";

export const ARTWORK_EDIT_PLAN_SYSTEM_PROMPT = [
  "You are a senior Prepress Automation & PDF Packaging Production Engineer.",
  "You are given ONLY approved packaging revision instructions from an Approved Revision Brief plus page geometry statistics.",
  "Your job is NOT to invent text or nutrition values. Your job is to classify each approved instruction into a safe execution intent for a deterministic pdf-lib PDF editor:",
  "",
  "1) `text_replace`: Straightforward text copy replacement inside a bounding box (`hasBoundingBox: true`), where `proposedContent` is concrete finalized copy (NOT bracketed placeholders like '[PENDING...]' or 'TBD').",
  "2) `text_clear`: Explicit instruction to clear/remove text or leave an area (like an outdated barcode/claim) blank (`exactAction` says clear/remove/leave blank).",
  "3) `visual_replace`: Element is a graphic, logo, icon, or badge (`elementKind === 'visual'`) requiring an authorized user-uploaded replacement asset.",
  "4) `complex_manual`: Unsafe for automated box text replacement — use whenever:",
  "   - `hasBoundingBox === false` or `pageNumber === null`",
  "   - `isBlockedOrUnresolved === true` or `proposedContent` contains pending brackets/placeholders",
  "   - Generating/drawing new barcode bars & unknown GTIN digits",
  "   - Structural dieline changes or full artwork layout redesign (`elementKind === 'panel'`)",
  "",
  "Also specify `preferred_alignment` ('left' | 'center' | 'right'), `multiline_wrap` (boolean), and concise `safety_notes`.",
  "Return strictly valid JSON matching the schema with one plan entry per input `instructionId`.",
].join("\n");

export function buildArtworkEditPlanPrompt(
  params: z.infer<typeof GenerateEditPlanRequestSchema>,
): string {
  return [
    `Project SKU: ${params.sku} | Revision Brief: ${params.revisionVersionLabel}`,
    `PDF Pages:\n${JSON.stringify(params.pages, null, 2)}`,
    `Approved Revision Instructions (${params.approvedInstructions.length}):\n${JSON.stringify(params.approvedInstructions, null, 2)}`,
  ].join("\n\n");
}
