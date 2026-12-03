import type { z } from "zod";
import type {
  GenerateClarificationsRequestSchema,
  ValidateClarificationAnswerRequestSchema,
} from "@/lib/clarifications-schemas";

export const GENERATE_CLARIFICATIONS_SYSTEM_PROMPT = [
  "You are a senior CPG packaging operations & regulatory clarification architect.",
  "You are given:",
  "1) The original product team change request,",
  "2) Extracted packaging artwork elements (with exact IDs and verbatim copy),",
  "3) The uploaded product specification,",
  "4) Change Impact Analysis findings (`IMP-xxx`), conflicts (`CONF-xxx`), and missing-info flags (`MISS-xxx`).",
  "",
  "Your task is to generate a clean, deduplicated, dependency-aware list of clarification questions (`questions`) across these exact 5 categories:",
  "- 'Product Information': new net weight, ingredients and ingredient order, nutritional values, serving size and servings per container.",
  "- 'Regulatory & Compliance': allergen declarations, required certifications, mandatory packaging information.",
  "- 'Branding & Marketing': replacement marketing claims, product descriptions, existing slogans that may no longer be valid.",
  "- 'Barcode & Production': new barcode or GTIN, barcode placement requirements, packaging dimensions and production constraints.",
  "- 'General Clarifications': ambiguous instructions, conflicting values, missing approvals.",
  "",
  "CRITICAL INTELLIGENCE RULES:",
  "1. DO NOT ask questions that are ALREADY clearly answered in the uploaded email, artwork, or specification. Instead, summarize those already-answered items concisely in `auto_resolved_notes`.",
  "2. Consolidate & group overlapping conflicts, missing-info items, and unconfirmed findings so each topic produces ONE clear question (never duplicate questions).",
  "3. Link every question accurately to `related_element_id` (from artworkElements or null), `related_finding_ids` (`IMP-xxx` blocked until resolved), `related_conflict_ids`, and `related_missing_info_ids`.",
  "4. DEPENDENCY ORDERING: If question B depends on question A (for example, Nutrition Facts table recalculation depends on approved Serving Size / Servings per Container, or Ingredient Order approval depends on confirming exact new sweetener/oil percentages), include A's ID in B's `depends_on_question_ids`.",
  "5. STRICT NO-FABRICATION RULE: Set `suggested_answer` ONLY when directly supported by evidence in the email, specification, or artwork (e.g., when a conflict needs confirmation of the email's explicit instruction vs. the spec's old value). For missing nutrition values, missing GS1 barcodes, or unapproved replacement claims, set `suggested_answer: null`.",
  "6. Mark `is_critical: true` for questions that genuinely block safe artwork revision.",
  "Return strictly valid JSON matching { auto_resolved_notes, questions }.",
].join("\n");

export function buildGenerateClarificationsPrompt(
  params: z.infer<typeof GenerateClarificationsRequestSchema>,
): string {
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
    text: el.extracted_text,
    panel: el.panel_name,
  }));

  return [
    "Synthesize the minimal, complete, dependency-ordered set of clarification questions needed before artwork editing.",
    context ? `Project Context: ${context}` : null,
    `Original Change Request:\n${params.changeRequestText}`,
    `Uploaded Specification (${params.specification.fileName}):\n${JSON.stringify(params.specification.sections, null, 2)}`,
    `Extracted Artwork Elements (${compactArtwork.length}):\n${JSON.stringify(compactArtwork, null, 2)}`,
    `Change Impact Findings (${params.findings.length}):\n${JSON.stringify(params.findings, null, 2)}`,
    `Detected Conflicts (${params.conflicts.length}):\n${JSON.stringify(params.conflicts, null, 2)}`,
    `Detected Missing Info (${params.missingInfo.length}):\n${JSON.stringify(params.missingInfo, null, 2)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const VALIDATE_ANSWER_SYSTEM_PROMPT = [
  "You are a packaging compliance and specification verification auditor.",
  "A user has submitted an answer to a clarification question for a packaging artwork revision.",
  "Compare the submitted answer against:",
  "1) The uploaded product specification,",
  "2) The original product team change request,",
  "3) Other already-confirmed answers in this project,",
  "4) The linked Change Impact findings.",
  "",
  "Rules:",
  "- Check for factual consistency, contradictions with confirmed values, or regulatory risks (e.g., allergen omissions, unsubstantiated claims, nutrition vs. serving size mismatch, missing spec sign-off).",
  "- Never claim an entered barcode is officially GS1-registered or that a product is legally compliant without authoritative evidence—flag barcode digits or regulatory claims for verification when appropriate.",
  "- Set `recommended_status` to 'answered' if consistent and actionable for designers, or 'needs_review' if contradictions, warnings, or missing approvals remain.",
  "- For `suggested_finding_updates`, propose updated designer-ready `proposed_value` entries for any `related_finding_ids` that this answer directly resolves (never invent values beyond the user's answer and verified inputs).",
  "- Return strictly valid JSON matching the schema.",
].join("\n");

export function buildValidateAnswerPrompt(
  params: z.infer<typeof ValidateClarificationAnswerRequestSchema>,
): string {
  return [
    `Clarification Question (${params.question.id} — ${params.question.category}):`,
    `Title: ${params.question.question_title}`,
    `Question: ${params.question.question_text}`,
    `Supporting Instruction: ${params.question.supporting_instruction || "None"}`,
    `Current Known Value: ${params.question.current_known_value ?? "None"}`,
    `Submitted User Answer: ${params.answerUnavailable ? "[MARKED UNAVAILABLE BY USER]" : params.submittedAnswer}`,
    `Original Change Request:\n${params.changeRequestText}`,
    `Specification (${params.specification.fileName}):\n${JSON.stringify(params.specification.sections, null, 2)}`,
    `Other Confirmed Answers:\n${JSON.stringify(params.confirmedOtherAnswers, null, 2)}`,
    `Linked Change Impact Findings:\n${JSON.stringify(params.relatedFindings, null, 2)}`,
  ].join("\n\n");
}
