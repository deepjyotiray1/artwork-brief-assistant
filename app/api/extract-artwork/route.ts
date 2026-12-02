import { NextResponse } from "next/server";
import { createImagePart, generateValidatedJson } from "@/lib/gemini";
import { apiErrorResponse, handleGeminiError } from "@/lib/api-helpers";
import { PROMPTS } from "@/lib/prompts";
import {
  ArtworkElementListSchema,
  SupportedImageMimeTypeSchema,
} from "@/lib/schemas";
import type { ApiResponse, ExtractArtworkResponse } from "@/lib/types";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB

function normalizeMimeType(rawType: string, fileName?: string): string {
  const lower = rawType.trim().toLowerCase();
  if (lower === "image/jpg") return "image/jpeg";
  if (lower) return lower;

  const ext = fileName?.split(".").pop()?.toLowerCase();
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  return "";
}

/**
 * Step 1: POST /api/extract-artwork
 * Accepts a multipart/form-data image upload, sends it to Gemini with a
 * verbatim packaging-audit prompt, validates against ArtworkElement[] with Zod,
 * and retries once on validation failure.
 */
export async function POST(
  request: Request,
): Promise<NextResponse<ApiResponse<ExtractArtworkResponse>>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    return apiErrorResponse(
      "extract-artwork",
      400,
      "INVALID_REQUEST",
      "Content-Type must be multipart/form-data with an 'image' file field.",
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiErrorResponse(
      "extract-artwork",
      400,
      "INVALID_REQUEST",
      "Failed to parse multipart form data.",
    );
  }

  const uploaded = formData.get("image") ?? formData.get("file");
  if (!(uploaded instanceof File) || uploaded.size === 0) {
    return apiErrorResponse(
      "extract-artwork",
      400,
      "INVALID_REQUEST",
      "Missing non-empty image file in 'image' (or 'file') form field.",
    );
  }

  if (uploaded.size > MAX_IMAGE_BYTES) {
    return apiErrorResponse(
      "extract-artwork",
      400,
      "INVALID_REQUEST",
      `Image file exceeds maximum allowed size of ${MAX_IMAGE_BYTES / (1024 * 1024)} MB.`,
    );
  }

  const normalizedMime = normalizeMimeType(uploaded.type, uploaded.name);
  const parsedMime = SupportedImageMimeTypeSchema.safeParse(normalizedMime);
  if (!parsedMime.success) {
    return apiErrorResponse(
      "extract-artwork",
      400,
      "INVALID_REQUEST",
      `Unsupported image MIME type '${uploaded.type || "unknown"}'. Allowed: image/png, image/jpeg, image/webp.`,
    );
  }

  const rawPackContext = formData.get("packContext");
  const packContext =
    typeof rawPackContext === "string" && rawPackContext.trim().length > 0
      ? rawPackContext.trim()
      : undefined;

  const arrayBuffer = await uploaded.arrayBuffer();
  const base64Data = Buffer.from(arrayBuffer).toString("base64");

  try {
    const elements = await generateValidatedJson({
      systemInstruction: PROMPTS.extractArtwork.system,
      contents: [
        {
          role: "user",
          parts: [
            createImagePart(base64Data, parsedMime.data),
            { text: PROMPTS.extractArtwork.buildUserPrompt(packContext) },
          ],
        },
      ],
      schema: ArtworkElementListSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    return NextResponse.json({
      ok: true,
      step: "extract-artwork",
      data: { elements },
    });
  } catch (err) {
    return handleGeminiError("extract-artwork", err);
  }
}
