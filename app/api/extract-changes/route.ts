import { NextResponse } from "next/server";
import {
  apiErrorResponse,
  handleGeminiError,
  parseJsonBody,
} from "@/lib/api-helpers";
import { generateValidatedJson } from "@/lib/gemini";
import { PROMPTS } from "@/lib/prompts";
import {
  ExtractChangesRequestSchema,
  RequestedChangeListSchema,
} from "@/lib/schemas";
import type {
  ApiResponse,
  ExtractChangesResponse,
} from "@/lib/types";

/**
 * Step 2: POST /api/extract-changes
 * Accepts email text (JSON `{ emailText, emailSubject?, sender? }` / `{ email }`
 * or raw `text/plain`), extracts literal change requests via Gemini,
 * validates against RequestedChange[] with Zod (retrying once on failure).
 */
export async function POST(
  request: Request,
): Promise<NextResponse<ApiResponse<ExtractChangesResponse>>> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  let input: {
    emailText: string;
    emailSubject?: string;
    sender?: string;
  };
  if (contentType.includes("text/plain")) {
    const rawText = (await request.text()).trim();
    if (!rawText) {
      return apiErrorResponse(
        "extract-changes",
        400,
        "INVALID_REQUEST",
        "Request body must contain non-empty email text.",
      );
    }
    input = { emailText: rawText };
  } else {
    const parsed = await parseJsonBody(
      request,
      "extract-changes",
      ExtractChangesRequestSchema,
    );
    if (!parsed.ok) {
      return parsed.response;
    }
    input = parsed.data;
  }

  try {
    const changes = await generateValidatedJson({
      systemInstruction: PROMPTS.extractChanges.system,
      contents: [
        {
          role: "user",
          parts: [{ text: PROMPTS.extractChanges.buildUserPrompt(input) }],
        },
      ],
      schema: RequestedChangeListSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    return NextResponse.json({
      ok: true,
      step: "extract-changes",
      data: { changes },
    });
  } catch (err) {
    return handleGeminiError("extract-changes", err);
  }
}
