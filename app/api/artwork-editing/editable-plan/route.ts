import { NextResponse } from "next/server";
import {
  EditableAiPlanRequestSchema,
  GeminiEditableAiPlanResponseSchema,
} from "@/lib/editable-artwork-schemas";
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

const SYSTEM_PROMPT = `You are a senior prepress packaging artwork engineer operating an internal vector artwork editor.
Your job is to map each Approved Revision Brief instruction onto the exact existing EditableArtworkElement ID in the structured artwork document.

CRITICAL RULES:
1. NEVER invent new artwork text, nutrition numbers, or barcodes. Use the approved proposedContent verbatim.
2. Always match against an actual element ID from the provided artworkElements list (targetElementId).
3. Set preserveOriginalStyle = true whenever changing text so original typography, font size, weight, color, and alignment stay intact.
4. If an instruction is ambiguous, targets an image/graphic without a replacement asset, touches a locked background, or has no clear matching element ID, set operation to "require_user_confirmation" or "manual_design_required" and requiresConfirmation = true. NEVER guess and edit an unrelated element.`;

/**
 * POST /api/artwork-editing/editable-plan
 * Generates a structured Gemini AI edit plan referencing exact EditableArtworkElement IDs.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorJson(400, "INVALID_REQUEST", "Request body must be valid JSON.");
  }

  const parsed = EditableAiPlanRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Editable AI edit plan request validation failed.",
      parsed.error.flatten(),
    );
  }

  const data = parsed.data;

  try {
    const { model } = getGeminiConfig();

    const userPrompt = JSON.stringify(
      {
        projectId: data.projectId,
        sku: data.sku,
        revisionVersionLabel: data.revisionVersionLabel,
        artworkElements: data.artworkElements,
        approvedInstructions: data.approvedInstructions,
      },
      null,
      2,
    );

    const out = await generateValidatedJson({
      systemInstruction: SYSTEM_PROMPT,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Map each approved instruction to an exact artworkElements[i].id and return structured operations:\n\n${userPrompt}`,
            },
          ],
        },
      ],
      schema: GeminiEditableAiPlanResponseSchema,
      temperature: 0.05,
      maxRetries: 1,
    });

    const validElementIds = new Set(data.artworkElements.map((e) => e.id));
    const sanitizedOps = out.operations.map((op) => {
      const targetExists =
        op.targetElementId !== null && validElementIds.has(op.targetElementId);
      if (!targetExists) {
        return {
          ...op,
          targetElementId: null,
          operation:
            op.operation === "manual_design_required"
              ? ("manual_design_required" as const)
              : ("require_user_confirmation" as const),
          requiresConfirmation: true,
        };
      }
      return op;
    });

    return NextResponse.json({
      ok: true,
      data: {
        operations: sanitizedOps,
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
