import type { z } from "zod";
import type {
  AnalyzeRequestSchema,
  AnalyzeResponseSchema,
  AnalyzedChangeSchema,
  AnalyzedChangeSourceSchema,
  AnalyzedChangeStatusSchema,
  ArtworkElementSchema,
  BoundingBoxSchema,
  BriefSchema,
  ConflictSchema,
  DoNotChangeSchema,
  ExtractArtworkRequestSchema,
  ExtractArtworkResponseSchema,
  ExtractChangesRequestSchema,
  ExtractChangesResponseSchema,
  FinalizeRequestSchema,
  FinalizeResponseSchema,
  MissingInfoSchema,
  PipelineStepIdSchema,
  RequestedChangeActionSchema,
  RequestedChangeSchema,
  SupportedImageMimeTypeSchema,
} from "@/lib/schemas";

// ============================================================================
// Shared Types
// ============================================================================

export type PipelineStepId = z.infer<typeof PipelineStepIdSchema>;
export type SupportedImageMimeType = z.infer<typeof SupportedImageMimeTypeSchema>;
export type BoundingBox = z.infer<typeof BoundingBoxSchema>;

// ============================================================================
// Core Domain Types (inferred from Zod schemas in /lib/schemas.ts)
// ============================================================================

export type ArtworkElement = z.infer<typeof ArtworkElementSchema>;
export type RequestedChangeAction = z.infer<typeof RequestedChangeActionSchema>;
export type RequestedChange = z.infer<typeof RequestedChangeSchema>;
export type AnalyzedChangeSource = z.infer<typeof AnalyzedChangeSourceSchema>;
export type AnalyzedChangeStatus = z.infer<typeof AnalyzedChangeStatusSchema>;
export type AnalyzedChange = z.infer<typeof AnalyzedChangeSchema>;
export type Conflict = z.infer<typeof ConflictSchema>;
export type MissingInfo = z.infer<typeof MissingInfoSchema>;
export type DoNotChange = z.infer<typeof DoNotChangeSchema>;
export type Brief = z.infer<typeof BriefSchema>;

// ============================================================================
// Pipeline Request & Response Types
// ============================================================================

export type ExtractArtworkRequest = z.infer<typeof ExtractArtworkRequestSchema>;
export type ExtractArtworkResponse = z.infer<typeof ExtractArtworkResponseSchema>;

export type ExtractChangesRequest = z.infer<typeof ExtractChangesRequestSchema>;
export type ExtractChangesResponse = z.infer<typeof ExtractChangesResponseSchema>;

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;

export type FinalizeRequest = z.infer<typeof FinalizeRequestSchema>;
export type FinalizeResponse = z.infer<typeof FinalizeResponseSchema>;

// ============================================================================
// API Envelope Types
// ============================================================================

export interface ApiErrorPayload {
  code:
    | "NOT_IMPLEMENTED"
    | "INVALID_REQUEST"
    | "MISSING_CONFIG"
    | "LLM_VALIDATION_ERROR"
    | "GEMINI_API_ERROR";
  message: string;
  step: PipelineStepId;
  details?: unknown;
}

export type ApiResponse<T> =
  | {
      ok: true;
      step: PipelineStepId;
      data: T;
    }
  | {
      ok: false;
      error: ApiErrorPayload;
    };
