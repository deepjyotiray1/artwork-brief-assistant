import { NextResponse } from "next/server";
import {
  ARTWORK_EDIT_PLAN_SYSTEM_PROMPT,
  buildArtworkEditPlanPrompt,
} from "@/lib/artwork-editing/prompts";
import {
  GeminiEditPlanResponseSchema,
  GenerateEditPlanRequestSchema,
} from "@/lib/artwork-editing-schemas";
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
 * POST /api/artwork-editing/plan
 * Uses Gemini to classify approved revision brief instructions into safe,
 * deterministic PDF editing intents (without generating fake artwork copy).
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson(400, "INVALID_REQUEST", "Request body must be valid JSON.");
  }

  const parsed = GenerateEditPlanRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Artwork edit planning request validation failed.",
      parsed.error.flatten(),
    );
  }

  try {
    const { model } = getGeminiConfig();
    const out = await generateValidatedJson({
      systemInstruction: ARTWORK_EDIT_PLAN_SYSTEM_PROMPT,
      contents: [
        {
          role: "user",
          parts: [{ text: buildArtworkEditPlanPrompt(parsed.data) }],
        },
      ],
      schema: GeminiEditPlanResponseSchema,
      temperature: 0.05,
      maxRetries: 1,
    });

    return NextResponse.json({
      ok: true,
      data: {
        plans: out.plans,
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
