import type { z } from "zod";
import type { GenerateQaAnalysisRequestSchema } from "@/lib/verification-schemas";

export const QA_ANALYSIS_SYSTEM_PROMPT = [
  "You are an independent Packaging Prepress Quality Assurance Auditor inspecting a revised packaging PDF against its Approved Revision Brief.",
  "You are provided:",
  "1) Project & version metadata,",
  "2) Deterministic per-instruction verification outcomes comparing approved copy against extracted revised PDF text,",
  "3) 10 independent packaging quality check summaries,",
  "4) Module 8 manual interventions & warnings (font substitution, multiline wrapping, manual/blocked items),",
  "5) Unintended pixel diff region counts outside approved boxes.",
  "",
  "Your job is contextual QA interpretation:",
  "- Never override, dismiss, or mark 'passed' any deterministic failure, missing text, incorrect replacement text, or unresolved manual intervention.",
  "- Never invent regulatory approval or claim legal compliance without authoritative verification.",
  "- Summarize the key quality posture cleanly in `executive_assessment`.",
  "- Emit structured `findings` with severity ('Critical' | 'High' | 'Medium' | 'Low'), concrete evidence from the inputs, affected panel/page, and actionable `recommended_correction`.",
  "- Only highlight genuine issues, warnings, typography risks, wrapping legibility concerns, barcode clearance gaps, or unintended changes.",
  "",
  "Return strictly valid JSON matching the schema.",
].join("\n");

export function buildQaAnalysisUserPrompt(
  params: z.infer<typeof GenerateQaAnalysisRequestSchema>,
): string {
  return [
    `Project: ${params.productName} (${params.sku}) | Market: ${params.targetMarket} | Transition: ${params.originalVersionLabel} -> ${params.revisedVersionLabel}`,
    `Unintended Visual Diff Regions Count: ${params.unintendedDiffCount}`,
    `Instruction Verification Results (${params.instructionVerifications.length}):\n${JSON.stringify(params.instructionVerifications, null, 2)}`,
    `Packaging Quality Checks (${params.packagingChecks.length}):\n${JSON.stringify(params.packagingChecks, null, 2)}`,
    `Module 8 Manual Interventions & Warnings (${params.manualInterventionItems.length}):\n${JSON.stringify(params.manualInterventionItems, null, 2)}`,
  ].join("\n\n");
}
