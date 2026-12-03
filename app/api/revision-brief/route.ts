import { NextResponse } from "next/server";
import {
  GeminiTransientError,
  generateValidatedJson,
  getGeminiConfig,
  LlmValidationError,
  MissingGeminiConfigError,
} from "@/lib/gemini";
import { normalizeRevisionBriefResult } from "@/lib/revision-brief/normalizer";
import {
  buildGenerateRevisionBriefPrompt,
  GENERATE_REVISION_BRIEF_SYSTEM_PROMPT,
} from "@/lib/revision-brief/prompts";
import {
  GeminiRevisionBriefResponseSchema,
  GenerateRevisionBriefRequestSchema,
} from "@/lib/revision-brief-schemas";

function errorJson(
  status: number,
  code: string,
  message: string,
  details?: unknown,
) {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status },
  );
}

/**
 * POST /api/revision-brief
 * Synthesizes Artwork Analysis, Product Specification, Change Request, Change Impact
 * findings/conflicts/missing info, and resolved Clarifications into a structured
 * Packaging Revision Brief via Gemini + deterministic normalization.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson(400, "INVALID_REQUEST", "Request body must be valid JSON.");
  }

  const parsed = GenerateRevisionBriefRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Revision brief generation request validation failed.",
      parsed.error.flatten(),
    );
  }

  const reqData = parsed.data;

  try {
    const { model } = getGeminiConfig();

    const geminiOut = await generateValidatedJson({
      systemInstruction: GENERATE_REVISION_BRIEF_SYSTEM_PROMPT,
      contents: [
        {
          role: "user",
          parts: [{ text: buildGenerateRevisionBriefPrompt(reqData) }],
        },
      ],
      schema: GeminiRevisionBriefResponseSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    const normalized = normalizeRevisionBriefResult({
      gemini: geminiOut,
      request: reqData,
    });

    return NextResponse.json({
      ok: true,
      data: {
        proposed_version: geminiOut.proposed_version,
        revision_summary: geminiOut.revision_summary,
        reason_for_revision: geminiOut.reason_for_revision,
        executive_summary: geminiOut.executive_summary,
        instructions: normalized.instructions,
        panel_groups: normalized.panel_groups,
        downstream_dependencies: normalized.downstream_dependencies,
        unresolved_items: normalized.unresolved_items,
        checklist: normalized.checklist,
        modelUsed: model,
      },
    });
  } catch (err) {
    if (err instanceof MissingGeminiConfigError) {
      return errorJson(500, "MISSING_CONFIG", err.message);
    }
    if (err instanceof GeminiTransientError) {
      return errorJson(
        err.statusCode,
        err.statusCode === 429 ? "RATE_LIMIT" : "GEMINI_UNAVAILABLE",
        err.message,
      );
    }
    if (err instanceof LlmValidationError) {
      return errorJson(502, "LLM_VALIDATION_ERROR", err.message, err.details);
    }
    const message =
      err instanceof Error ? err.message : "Unexpected Gemini API error.";
    return errorJson(502, "GEMINI_API_ERROR", message);
  }
}
