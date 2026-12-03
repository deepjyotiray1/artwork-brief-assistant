import { NextResponse } from "next/server";
import { normalizeChangeImpactResult } from "@/lib/change-impact/normalizer";
import {
  buildChangeImpactReasoningPrompt,
  buildChangeRequestParserPrompt,
  CHANGE_IMPACT_REASONING_SYSTEM_PROMPT,
  CHANGE_REQUEST_PARSER_SYSTEM_PROMPT,
} from "@/lib/change-impact/prompts";
import {
  ChangeImpactRequestSchema,
  GeminiChangeImpactResponseSchema,
  ParsedChangeRequestListSchema,
} from "@/lib/change-impact-schemas";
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
 * POST /api/change-impact
 * 2-stage Gemini pipeline:
 *  Stage A: Parse explicit change requests verbatim from email/text.
 *  Stage B: Cross-reference requests × artwork elements × product specification
 *           to uncover direct changes, implied dependencies, conflicts, and gaps.
 * Post-processes output with deterministic coordinate linking and deduplication.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson(400, "INVALID_REQUEST", "Request body must be valid JSON.");
  }

  const parsedReq = ChangeImpactRequestSchema.safeParse(body);
  if (!parsedReq.success) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Change impact request validation failed.",
      parsedReq.error.flatten(),
    );
  }

  const data = parsedReq.data;

  try {
    const { model } = getGeminiConfig();

    // Stage A: Change request parsing
    const parsedRequestsOut = await generateValidatedJson({
      systemInstruction: CHANGE_REQUEST_PARSER_SYSTEM_PROMPT,
      contents: [
        {
          role: "user",
          parts: [
            { text: buildChangeRequestParserPrompt(data.changeRequestText) },
          ],
        },
      ],
      schema: ParsedChangeRequestListSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    // Stage B: Dependency reasoning, artwork matching, spec comparison, conflict & missing info detection
    const impactOut = await generateValidatedJson({
      systemInstruction: CHANGE_IMPACT_REASONING_SYSTEM_PROMPT,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: buildChangeImpactReasoningPrompt({
                productName: data.productName,
                sku: data.sku,
                targetMarket: data.targetMarket,
                parsedRequests: parsedRequestsOut.requests,
                artworkElements: data.artworkElements,
                specification: data.specification,
              }),
            },
          ],
        },
      ],
      schema: GeminiChangeImpactResponseSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    // Stage C: Deterministic coordinate linking, deduplication & safe defaults
    const normalized = normalizeChangeImpactResult({
      gemini: impactOut,
      parsedRequests: parsedRequestsOut.requests,
      artworkElements: data.artworkElements,
    });

    return NextResponse.json({
      ok: true,
      data: {
        parsedRequests: parsedRequestsOut.requests,
        findings: normalized.findings,
        conflicts: normalized.conflicts,
        missingInfo: normalized.missingInfo,
        summary: normalized.summary,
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
