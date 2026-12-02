import { NextResponse } from "next/server";
import { handleGeminiError, parseJsonBody } from "@/lib/api-helpers";
import { generateValidatedJson } from "@/lib/gemini";
import { PROMPTS } from "@/lib/prompts";
import { BriefSchema, FinalizeRequestSchema } from "@/lib/schemas";
import type { ApiResponse, FinalizeResponse } from "@/lib/types";

/**
 * Step 4: POST /api/finalize
 * Incorporates brand manager answers (`user_answers`) into the analyzed
 * changes and returns a Zod-validated Brief (`{ rows, do_not_change }`).
 */
export async function POST(
  request: Request,
): Promise<NextResponse<ApiResponse<FinalizeResponse>>> {
  const parsed = await parseJsonBody(request, "finalize", FinalizeRequestSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const brief = await generateValidatedJson({
      systemInstruction: PROMPTS.finalize.system,
      contents: [
        {
          role: "user",
          parts: [{ text: PROMPTS.finalize.buildUserPrompt(parsed.data) }],
        },
      ],
      schema: BriefSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    return NextResponse.json({
      ok: true,
      step: "finalize",
      data: brief,
    });
  } catch (err) {
    return handleGeminiError("finalize", err);
  }
}
