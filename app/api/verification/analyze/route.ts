import { NextResponse } from "next/server";
import {
  GeminiTransientError,
  generateValidatedJson,
  getGeminiConfig,
  LlmValidationError,
  MissingGeminiConfigError,
} from "@/lib/gemini";
import {
  buildQaAnalysisUserPrompt,
  QA_ANALYSIS_SYSTEM_PROMPT,
} from "@/lib/verification/prompts";
import {
  GeminiQaReportResponseSchema,
  GenerateQaAnalysisRequestSchema,
} from "@/lib/verification-schemas";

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
 * POST /api/verification/analyze
 * Performs independent contextual QA assessment on deterministic PDF checks,
 * instruction matches, Module 8 warnings, and visual diff summaries via Gemini.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson(400, "INVALID_REQUEST", "Request body must be valid JSON.");
  }

  const parsed = GenerateQaAnalysisRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Quality verification analysis request validation failed.",
      parsed.error.flatten(),
    );
  }

  try {
    const { model } = getGeminiConfig();
    const out = await generateValidatedJson({
      systemInstruction: QA_ANALYSIS_SYSTEM_PROMPT,
      contents: [
        {
          role: "user",
          parts: [{ text: buildQaAnalysisUserPrompt(parsed.data) }],
        },
      ],
      schema: GeminiQaReportResponseSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    return NextResponse.json({
      ok: true,
      data: {
        executive_assessment: out.executive_assessment,
        findings: out.findings,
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
