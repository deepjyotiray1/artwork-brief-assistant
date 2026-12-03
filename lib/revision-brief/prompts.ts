import type { z } from "zod";
import type { GenerateRevisionBriefRequestSchema } from "@/lib/revision-brief-schemas";

export const GENERATE_REVISION_BRIEF_SYSTEM_PROMPT = [
  "You are a principal Packaging Creative Operations Lead preparing an agency-ready, production-grade Packaging Revision Brief.",
  "You are given:",
  "1) Project metadata (name, product, SKU, current version, market),",
  "2) Extracted artwork elements (`artworkElements` with exact IDs, verbatim `extracted_text`, panel names, and page numbers),",
  "3) Uploaded product specification (`specification`),",
  "4) Original product team change request (`changeRequestText`),",
  "5) Human-reviewed Change Impact findings (`findings`), conflicts (`conflicts`), and missing info (`missingInfo`),",
  "6) Clarification resolutions (`clarifications` with user answers, statuses, and reviewer comments).",
  "",
  "Generate a complete, structured revision brief matching the JSON schema:",
  "",
  "1. OVERVIEW FIELDS:",
  "   - `proposed_version`: increment cleanly from `currentVersion` (e.g., v2.4 -> v2.5 or v1.0 -> v1.1).",
  "   - `revision_summary`: concise overview of all approved/requested revisions.",
  "   - `reason_for_revision`: business/regulatory/formulation driver from the change request.",
  "   - `executive_summary`: clear summary highlighting confirmed changes, panel coverage, and any remaining blockers.",
  "",
  "2. DETAILED CHANGE INSTRUCTIONS (`instructions`):",
  "   - Include ONE instruction per distinct artwork element needing revision (never duplicate the same element + action).",
  "   - Ignore Change Impact findings explicitly marked `human_decision === 'rejected'` unless a replacement clarification overrides them.",
  "   - Link exact `element_id` (from `artworkElements`, or `null` for brand-new additions), exact `related_finding_id` (`IMP-xxx`), and `related_clarification_ids` (`CLR-xxx`).",
  "   - Preserve verbatim `current_content` from the artwork element.",
  "   - Populate `proposed_content` using ONLY confirmed email instructions, verified specification rows, human finding edits, or resolved clarification answers. NEVER invent nutrition values, GS1 barcode digits, or regulatory claims!",
  "   - If a finding or linked clarification is still unresolved/blocked/unavailable, set `is_blocked_or_unresolved: true` and write an explicit pending directive in `proposed_content` (e.g., '[PENDING CLARIFICATION — awaiting updated Nutrition Facts values]').",
  "   - Write crisp `exact_action` (e.g., 'Replace text copy', 'Clear barcode digits and bars; leave box blank', 'Update nutrition table values once Regulatory sign-off arrives').",
  "",
  "3. DOWNSTREAM DEPENDENCIES (`downstream_dependencies`):",
  "   - Summarize packaging dependencies (Nutrition Facts, Ingredients, Allergens, Net Quantity, Barcode, Marketing Claims, Serving Information, Regulatory Information) referencing `related_instruction_ids`, with honest `status` ('resolved' | 'needs_verification' | 'blocked').",
  "",
  "4. UNRESOLVED ITEMS (`unresolved_items`):",
  "   - Explicitly list every unanswered clarification, unresolved conflict, missing specification value, or item needing regulatory/production verification. Never convert unresolved items into approved instructions.",
  "",
  "5. FINAL REVISION CHECKLIST (`checklist`):",
  "   - Practical, SKU-specific verification steps for Designer, Product Manager, Regulatory, and Production.",
  "",
  "Return strictly valid JSON matching the schema.",
].join("\n");

export function buildGenerateRevisionBriefPrompt(
  params: z.infer<typeof GenerateRevisionBriefRequestSchema>,
): string {
  const compactArtwork = params.artworkElements.map((el) => ({
    id: el.id,
    name: el.element_name,
    category: el.category,
    text: el.extracted_text,
    panel: el.panel_name,
    page: el.page_number,
  }));

  return [
    `Project Metadata: ${params.projectName} | Product: ${params.productName} | SKU: ${params.sku} | Market: ${params.targetMarket} | Current Version: ${params.currentVersion}`,
    `Original Change Request:\n${params.changeRequestText}`,
    `Product Specification (${params.specification.fileName}):\n${JSON.stringify(params.specification.sections, null, 2)}`,
    `Extracted Artwork Elements (${compactArtwork.length}):\n${JSON.stringify(compactArtwork, null, 2)}`,
    `Change Impact Findings (${params.findings.length}):\n${JSON.stringify(params.findings, null, 2)}`,
    `Conflicts (${params.conflicts.length}):\n${JSON.stringify(params.conflicts, null, 2)}`,
    `Missing Info (${params.missingInfo.length}):\n${JSON.stringify(params.missingInfo, null, 2)}`,
    `Clarifications (${params.clarifications.length}):\n${JSON.stringify(params.clarifications, null, 2)}`,
  ].join("\n\n");
}
