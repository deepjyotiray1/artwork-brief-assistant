import { NextResponse } from "next/server";
import type { z } from "zod";
import {
  GeminiTransientError,
  LlmValidationError,
  MissingGeminiConfigError,
} from "@/lib/gemini";
import type { ApiErrorPayload, ApiResponse, PipelineStepId } from "@/lib/types";

/**
 * Builds a typed JSON error response for a pipeline route.
 */
export function apiErrorResponse(
  step: PipelineStepId,
  status: number,
  code: ApiErrorPayload["code"],
  message: string,
  details?: unknown,
): NextResponse<ApiResponse<never>> {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code,
        step,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status },
  );
}

/**
 * Parses and validates a JSON request body against a Zod schema.
 */
export async function parseJsonBody<TReqSchema extends z.ZodTypeAny>(
  request: Request,
  step: PipelineStepId,
  requestSchema: TReqSchema,
): Promise<
  | { ok: true; data: z.infer<TReqSchema> }
  | { ok: false; response: NextResponse<ApiResponse<never>> }
> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      ok: false,
      response: apiErrorResponse(
        step,
        400,
        "INVALID_REQUEST",
        "Request body must be valid JSON.",
      ),
    };
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      response: apiErrorResponse(
        step,
        400,
        "INVALID_REQUEST",
        "Request validation failed.",
        parsed.error.flatten(),
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Maps Gemini helper errors to consistent HTTP error responses.
 */
export function handleGeminiError(
  step: PipelineStepId,
  err: unknown,
): NextResponse<ApiResponse<never>> {
  if (err instanceof MissingGeminiConfigError) {
    return apiErrorResponse(step, 500, "MISSING_CONFIG", err.message);
  }
  if (err instanceof GeminiTransientError) {
    return apiErrorResponse(
      step,
      err.statusCode,
      "GEMINI_API_ERROR",
      err.message,
    );
  }
  if (err instanceof LlmValidationError) {
    return apiErrorResponse(
      step,
      502,
      "LLM_VALIDATION_ERROR",
      err.message,
      err.details,
    );
  }
  const message =
    err instanceof Error ? err.message : "Unexpected Gemini API error.";
  return apiErrorResponse(step, 502, "GEMINI_API_ERROR", message);
}

/**
 * Shared helper for pipeline API route stubs.
 * Validates the incoming JSON payload against the step's request schema,
 * then returns 501 Not Implemented until the LLM call is wired up.
 */
export async function handlePipelineStub<TReqSchema extends z.ZodTypeAny>(
  request: Request,
  step: PipelineStepId,
  requestSchema: TReqSchema,
  todoNote: string,
): Promise<NextResponse<ApiResponse<never>>> {
  const parsed = await parseJsonBody(request, step, requestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  return apiErrorResponse(
    step,
    501,
    "NOT_IMPLEMENTED",
    `Pipeline step '${step}' is scaffolded but not implemented yet. ${todoNote}`,
  );
}
