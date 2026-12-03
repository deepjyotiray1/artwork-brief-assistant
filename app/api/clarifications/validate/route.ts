import { NextResponse } from "next/server";
import {
  buildValidateAnswerPrompt,
  VALIDATE_ANSWER_SYSTEM_PROMPT,
} from "@/lib/clarifications/prompts";
import { runDeterministicAnswerChecks } from "@/lib/clarifications/validator-helpers";
import {
  GeminiAnswerValidationResponseSchema,
  ValidateClarificationAnswerRequestSchema,
} from "@/lib/clarifications-schemas";
import {
  GeminiTransientError,
  generateValidatedJson,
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
 * POST /api/clarifications/validate
 * Validates a submitted user clarification answer against the uploaded product
 * specification, change request, confirmed answers, and deterministic format rules.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson(400, "INVALID_REQUEST", "Request body must be valid JSON.");
  }

  const parsed = ValidateClarificationAnswerRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Clarification answer validation request is invalid.",
      parsed.error.flatten(),
    );
  }

  const data = parsed.data;
  const deterministic = runDeterministicAnswerChecks({
    category: data.question.category,
    questionText: data.question.question_text,
    submittedAnswer: data.submittedAnswer,
    answerUnavailable: data.answerUnavailable,
  });

  // Short-circuit if user marked information unavailable
  if (data.answerUnavailable) {
    return NextResponse.json({
      ok: true,
      data: {
        validation: {
          validated_at: new Date().toISOString(),
          is_consistent: false,
          recommended_status: "needs_review" as const,
          spec_comparison:
            "Information marked unavailable; cannot verify against specification.",
          request_comparison:
            "Dependent change request items remain unresolved.",
          contradictions: [],
          regulatory_flags: [
            "Required packaging information was marked unavailable.",
          ],
          format_checks: deterministic.formatChecks,
          summary:
            "Marked unavailable. Linked artwork findings remain flagged for clarification.",
        },
        suggested_finding_updates: [],
      },
    });
  }

  // Optional Sandbox / Test Mode (opt-in from UI for demo/test runs; disabled by default)
  if (
    data.testMode === true &&
    !data.answerUnavailable &&
    data.submittedAnswer.trim().length > 0
  ) {
    const relatedSet = new Set(data.question.related_finding_ids);
    const suggested = data.relatedFindings
      .filter((f) => relatedSet.has(f.id))
      .map((f) => ({
        finding_id: f.id,
        proposed_value: data.submittedAnswer.trim(),
        reasoning: "TEST DATA - NOT FOR PRODUCTION: Accepted in Test Mode.",
      }));

    return NextResponse.json({
      ok: true,
      data: {
        validation: {
          validated_at: new Date().toISOString(),
          is_consistent: true,
          recommended_status: "answered" as const,
          spec_comparison:
            "TEST MODE ACTIVE: Specification cross-check bypassed for workflow testing.",
          request_comparison:
            "TEST MODE ACTIVE: Answer accepted to unblock downstream workflow testing.",
          contradictions: [],
          regulatory_flags: [
            "TEST DATA - NOT FOR PRODUCTION: Answer validated under explicit Sandbox Test Mode; verify real data before print release.",
          ],
          format_checks: [
            "TEST MODE: Status set to answered for end-to-end testing.",
          ],
          summary:
            "TEST DATA - NOT FOR PRODUCTION: Passed validation under Sandbox Test Mode.",
        },
        suggested_finding_updates: suggested,
      },
    });
  }

  try {
    const aiOut = await generateValidatedJson({
      systemInstruction: VALIDATE_ANSWER_SYSTEM_PROMPT,
      contents: [
        {
          role: "user",
          parts: [{ text: buildValidateAnswerPrompt(data) }],
        },
      ],
      schema: GeminiAnswerValidationResponseSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    const finalRecommendedStatus =
      deterministic.hasHardWarning || !aiOut.is_consistent
        ? "needs_review"
        : aiOut.recommended_status;

    const relatedSet = new Set(data.question.related_finding_ids);

    return NextResponse.json({
      ok: true,
      data: {
        validation: {
          validated_at: new Date().toISOString(),
          is_consistent: aiOut.is_consistent && !deterministic.hasHardWarning,
          recommended_status: finalRecommendedStatus,
          spec_comparison: aiOut.spec_comparison,
          request_comparison: aiOut.request_comparison,
          contradictions: aiOut.contradictions,
          regulatory_flags: aiOut.regulatory_flags,
          format_checks: deterministic.formatChecks,
          summary: aiOut.summary,
        },
        suggested_finding_updates: aiOut.suggested_finding_updates.filter((u) =>
          relatedSet.has(u.finding_id),
        ),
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
