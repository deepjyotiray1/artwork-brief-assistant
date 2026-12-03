import { z } from "zod";
import { PACKAGING_QUALITY_CHECK_CATEGORIES } from "@/lib/verification-types";

export const QaFindingSeveritySchema = z.enum([
  "Critical",
  "High",
  "Medium",
  "Low",
]);

export const QaCategorySchema = z.enum(PACKAGING_QUALITY_CHECK_CATEGORIES);

export const QaInstructionVerificationInputSchema = z.object({
  instructionId: z.string().min(1),
  elementId: z.string().nullable(),
  elementName: z.string().min(1),
  artworkPanel: z.string().min(1),
  pageNumber: z.number().int().min(1).nullable(),
  expectedApprovedContent: z.string(),
  originalContent: z.string(),
  observedRevisedText: z.string(),
  wasApplied: z.boolean(),
  matchesApprovedContent: z.boolean(),
  isReadable: z.boolean(),
  requiresManualVerification: z.boolean(),
  checkOutcome: z.enum(["passed", "warning", "failed", "manual_required"]),
  evidenceDetail: z.string(),
});

export const QaManualWarningInputSchema = z.object({
  id: z.string().min(1),
  instructionId: z.string().nullable(),
  elementName: z.string().min(1),
  artworkPanel: z.string().min(1),
  sourceKind: z.string(),
  issueDescription: z.string(),
  warnings: z.array(z.string()),
});

export const QaPackagingCheckInputSchema = z.object({
  id: z.string().min(1),
  category: QaCategorySchema,
  status: z.enum(["passed", "warning", "failed", "manual_required"]),
  summary: z.string(),
  evidence: z.string(),
});

export const GenerateQaAnalysisRequestSchema = z.object({
  projectId: z.string().min(1),
  productName: z.string().min(1),
  sku: z.string().min(1),
  targetMarket: z.string().min(1),
  originalVersionLabel: z.string().min(1),
  revisedVersionLabel: z.string().min(1),
  instructionVerifications: z.array(QaInstructionVerificationInputSchema),
  packagingChecks: z.array(QaPackagingCheckInputSchema),
  manualInterventionItems: z.array(QaManualWarningInputSchema),
  unintendedDiffCount: z.number().int().min(0),
});

export const GeminiQaFindingSchema = z.object({
  finding_id: z.string().min(1),
  related_instruction_id: z.string().nullable(),
  page_number: z.number().int().min(1).nullable(),
  artwork_panel: z.string().min(1),
  title: z.string().min(1),
  issue_description: z.string().min(1),
  severity: QaFindingSeveritySchema,
  category: z.string().min(1),
  evidence: z.string().min(1),
  recommended_correction: z.string().min(1),
  confidence: z.number().min(0).max(1),
});

export const GeminiQaReportResponseSchema = z.object({
  executive_assessment: z.string().min(1),
  findings: z.array(GeminiQaFindingSchema),
});

export type GeminiQaReportResponse = z.infer<
  typeof GeminiQaReportResponseSchema
>;
