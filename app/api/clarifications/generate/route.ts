import { NextResponse } from "next/server";
import { normalizeGeneratedClarifications } from "@/lib/clarifications/normalizer";
import {
  buildGenerateClarificationsPrompt,
  GENERATE_CLARIFICATIONS_SYSTEM_PROMPT,
} from "@/lib/clarifications/prompts";
import {
  GeminiGenerateClarificationsResponseSchema,
  GenerateClarificationsRequestSchema,
} from "@/lib/clarifications-schemas";
import {
  GeminiTransientError,
  generateValidatedJson,
  getGeminiConfig,
  LlmValidationError,
  MissingGeminiConfigError,
} from "@/lib/gemini";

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
 * POST /api/clarifications/generate
 * Synthesizes deduplicated, dependency-aware clarification questions from
 * Change Impact findings, conflicts, missing info, artwork, and specification.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson(400, "INVALID_REQUEST", "Request body must be valid JSON.");
  }

  const parsed = GenerateClarificationsRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Clarification generation request validation failed.",
      parsed.error.flatten(),
    );
  }

  const data = parsed.data;

  try {
    const { model } = getGeminiConfig();

    const geminiOut = await generateValidatedJson({
      systemInstruction: GENERATE_CLARIFICATIONS_SYSTEM_PROMPT,
      contents: [
        {
          role: "user",
          parts: [{ text: buildGenerateClarificationsPrompt(data) }],
        },
      ],
      schema: GeminiGenerateClarificationsResponseSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    const normalized = normalizeGeneratedClarifications({
      gemini: geminiOut,
      artworkElements: data.artworkElements,
      findings: data.findings,
      conflicts: data.conflicts,
      missingInfo: data.missingInfo,
    });

    return NextResponse.json({
      ok: true,
      data: {
        questions: normalized.questions,
        autoResolvedNotes: normalized.autoResolvedNotes,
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
    return errorJson(
      502,
      "GEMINI_API_ERROR",
      err instanceof Error ? err.message : "Unexpected Gemini API error.",
    );
  }
}
