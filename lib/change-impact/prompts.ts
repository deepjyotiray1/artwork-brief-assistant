import type {
  ArtworkElementForImpactSchema,
  ParsedSpecificationSummarySchema,
} from "@/lib/change-impact-schemas";
import type { ParsedChangeRequestItem } from "@/lib/change-impact-types";
import type { z } from "zod";

export const CHANGE_REQUEST_PARSER_SYSTEM_PROMPT = [
  "You are a senior packaging operations analyst parsing a product team change request email or brief.",
  "Extract EVERY explicit change instruction as a separate item in `requests`.",
  "Rules:",
  "1. Assign sequential IDs: CRQ-001, CRQ-002, ...",
  "2. Set `email_quote` to an EXACT verbatim substring/sentence from the change request text.",
  "3. Put any explicitly stated current/old value into `requested_from` (verbatim or null if unstated), and requested new value/instruction into `requested_to` (verbatim or null if removing/blanking).",
  "4. Choose `action` accurately: 'replace' | 'remove' | 'leave_blank' | 'add' | 'update' | 'clarify'.",
  "5. Do NOT infer downstream dependencies yet—extract only what the message explicitly requests.",
  "Return strictly valid JSON matching { requests }.",
].join(" ");

export function buildChangeRequestParserPrompt(
  changeRequestText: string,
): string {
  return [
    "Extract every explicit packaging change instruction from the following product team communication:",
    changeRequestText,
  ].join("\n\n");
}

export const CHANGE_IMPACT_REASONING_SYSTEM_PROMPT = [
  "You are a principal CPG packaging artwork, regulatory, and prepress dependency analyst.",
  "You are given:",
  "(a) Parsed explicit change requests (`CRQ-xxx`) extracted from the product team email,",
  "(b) Extracted packaging artwork elements (`artworkElements`) with exact IDs, verbatim `extracted_text`, panel names, detection sources, and confidence scores,",
  "(c) Extracted product specification rows/lines (`specification`).",
  "",
  "Perform systematic cross-referencing and dependency reasoning:",
  "",
  "1. DIRECT CHANGES (`change_type: 'direct'`):",
  "   - Match each `CRQ-xxx` against EVERY matching occurrence in `artworkElements` across ALL panels (front, back, sides, flaps). Never stop at the first occurrence if a quantity, ingredient, or claim appears in multiple places.",
  "   - Cite exact `element_id` from `artworkElements` (or `null` if no matching element was found in artwork), exact `current_value` verbatim from the artwork element, `requested_value` from the email (for removals or leave-blank instructions, write a clear explicit directive such as '[LEAVE BLANK — pending GS1]' or '[REMOVE]', never an empty string), `email_quote`, `spec_reference` (matching spec line or 'Not found in specification'), and clear `ai_reasoning`.",
  "",
  "2. IMPLIED DEPENDENCIES (`change_type: 'implied'`):",
  "   - Reason about downstream packaging dependencies NOT directly requested in the email and emit them with `change_type: 'implied'` and `requires_human_verification: true` (use `change_type: 'review_required'` only when an element is unlocated in artwork or ambiguous):",
  "     • Net quantity declarations repeated on multiple panels.",
  "     • Serving information and servings per container when pack weight changes (flag as review_required unless exact serving math & approved serving size are explicitly confirmed).",
  "     • Nutrition Facts panel values when pack weight, serving size, or ingredients (sweeteners/oils) change — NEVER invent nutrition numbers! Propose 'Requires updated nutrition table from Regulatory/R&D' and set `requires_human_verification: true`.",
  "     • Ingredient declaration ordering (descending by weight) and wording when sweeteners, oils, or ingredients change.",
  "     • Allergen statements requiring review after ingredient swaps (never assume allergens are removed without evidence).",
  "     • Product claims / badges that may become invalid after recipe or weight change.",
  "     • Barcode box & adjacent GS1/SKU identifiers when barcode is blanked or pack size changes.",
  "     • Marketing copy replacement impact on available text box space, typography, wrapping, and neighboring artwork elements.",
  "   - Link each implied child finding to its triggering `parent_request_id` (`CRQ-xxx`) and primary `parent_finding_id` (`IMP-xxx`) where applicable.",
  "",
  "3. CONFLICTS (`conflicts`):",
  "   - Detect contradictions across Email vs. Artwork vs. Specification (e.g. email states 600g while specification still lists 480g; email replaces honey with date syrup while spec still lists honey; email requests editing copy not found in artwork).",
  "   - Record `email_says`, `artwork_says`, `specification_says`, `severity`, `clarification_question`, and `related_finding_ids`.",
  "",
  "4. MISSING INFORMATION (`missing_info`):",
  "   - Identify specific missing approvals, numbers, or assets required to safely revise the artwork (e.g. missing GS1 barcode digits, unapproved nutrition values for reformulated recipe, missing updated ingredient percentages, serving size confirmation).",
  "   - Generate concrete, specific questions (`question`, `why_needed`, `affected_area`, `related_request_id`, `related_finding_ids`).",
  "",
  "STRICT ANTI-FABRICATION RULES:",
  "- NEVER invent `element_id` values not present in `artworkElements`.",
  "- NEVER invent nutrition figures, serving counts, ingredient percentages, or specification lines.",
  "- Keep `confidence` honest (`0.35–0.75` for uncertain/implied dependencies; higher only with strong verbatim alignment).",
  "- Set `requires_human_verification: true` whenever an implied dependency, conflict, missing spec value, or low-confidence detection is involved.",
  "- Write a concise, strictly factual `overview` summarizing the actual findings.",
  "- Return strictly valid JSON matching the required schema.",
].join("\n");

export function buildChangeImpactReasoningPrompt(params: {
  productName?: string;
  sku?: string;
  targetMarket?: string;
  parsedRequests: ParsedChangeRequestItem[];
  artworkElements: z.infer<typeof ArtworkElementForImpactSchema>[];
  specification: z.infer<typeof ParsedSpecificationSummarySchema>;
}): string {
  const context = [
    params.productName ? `Product: ${params.productName}` : null,
    params.sku ? `SKU: ${params.sku}` : null,
    params.targetMarket ? `Target Market: ${params.targetMarket}` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  const compactArtwork = params.artworkElements.map((el) => ({
    id: el.id,
    name: el.element_name,
    category: el.category,
    kind: el.element_kind,
    text: el.extracted_text,
    panel: el.panel_name,
    page: el.page_number,
    source: el.coordinate_source,
    conf: Number(el.confidence.toFixed(2)),
    desc: el.visual_description,
  }));

  return [
    "Perform a complete Change Impact Analysis comparing the parsed change requests, extracted packaging artwork elements, and uploaded product specification.",
    context ? `Project Context: ${context}` : null,
    `Parsed Change Requests JSON:\n${JSON.stringify(params.parsedRequests, null, 2)}`,
    `Extracted Artwork Elements (${compactArtwork.length}):\n${JSON.stringify(compactArtwork, null, 2)}`,
    `Uploaded Product Specification (${params.specification.fileName}, ${params.specification.extension.toUpperCase()}):\n${JSON.stringify(params.specification.sections, null, 2)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
