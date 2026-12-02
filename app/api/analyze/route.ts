import { NextResponse } from "next/server";
import { handleGeminiError, parseJsonBody } from "@/lib/api-helpers";
import { generateValidatedJson } from "@/lib/gemini";
import { PROMPTS } from "@/lib/prompts";
import { AnalyzeRequestSchema, AnalyzeResponseSchema } from "@/lib/schemas";
import type { AnalyzeResponse, ApiResponse } from "@/lib/types";

/**
 * Step 3: POST /api/analyze
 * Accepts `{ elements: ArtworkElement[], changes: RequestedChange[] }`,
 * runs step-by-step cross-reference reasoning via Gemini to produce
 * `{ changes, conflicts, missing_info, do_not_change }`,
 * validates with Zod, and retries once on validation failure.
 */
export async function POST(
  request: Request,
): Promise<NextResponse<ApiResponse<AnalyzeResponse>>> {
  const parsed = await parseJsonBody(request, "analyze", AnalyzeRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const analysis = await generateValidatedJson({
      systemInstruction: PROMPTS.analyze.system,
      contents: [
        {
          role: "user",
          parts: [{ text: PROMPTS.analyze.buildUserPrompt(parsed.data) }],
        },
      ],
      schema: AnalyzeResponseSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    return NextResponse.json({
      ok: true,
      step: "analyze",
      data: analysis,
    });
  } catch (err) {
    return handleGeminiError("analyze", err);
  }
}
