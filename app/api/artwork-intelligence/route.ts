import { NextResponse } from "next/server";
import type { Part } from "@google/genai";
import { normalizeArtworkIntelligenceResult } from "@/lib/artwork-intelligence-normalizer";
import {
  ARTWORK_INTELLIGENCE_SYSTEM_PROMPT,
  buildArtworkIntelligenceUserPrompt,
} from "@/lib/artwork-intelligence-prompt";
import {
  ArtworkIntelligenceClientPayloadSchema,
  GeminiArtworkIntelligenceResponseSchema,
} from "@/lib/artwork-intelligence-schemas";
import {
  createImagePart,
  GeminiTransientError,
  generateValidatedJson,
  getGeminiConfig,
  LlmValidationError,
  MissingGeminiConfigError,
} from "@/lib/gemini";

const MAX_PAGE_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB per rendered page image
const MAX_PAGES = 12;

function hasValidImageMagic(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  }
  if (mimeType === "image/jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }
  if (mimeType === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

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
 * POST /api/artwork-intelligence
 * Accepts multipart/form-data containing rendered page image(s) plus Zod-validated
 * native PDF text & OCR extraction blocks, invokes the existing Gemini pipeline,
 * and returns deterministically anchored, normalized detections.
 */
export async function POST(request: Request) {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("multipart/form-data")) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Content-Type must be multipart/form-data.",
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Failed to parse multipart form data.",
    );
  }

  const rawPayload = formData.get("payload");
  if (typeof rawPayload !== "string" || !rawPayload.trim()) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Missing 'payload' JSON metadata field.",
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawPayload);
  } catch {
    return errorJson(400, "INVALID_REQUEST", "'payload' must be valid JSON.");
  }

  const payloadResult =
    ArtworkIntelligenceClientPayloadSchema.safeParse(parsedJson);
  if (!payloadResult.success) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      "Payload validation failed.",
      payloadResult.error.flatten(),
    );
  }

  const payload = payloadResult.data;
  if (payload.pages.length > MAX_PAGES) {
    return errorJson(
      400,
      "INVALID_REQUEST",
      `Too many pages (${payload.pages.length}). Maximum supported per analysis is ${MAX_PAGES} pages.`,
    );
  }

  // Validate every rendered page image on the server
  const imageParts: Part[] = [];
  for (const pageMeta of payload.pages) {
    const fieldName = `pageImage_${pageMeta.pageNumber}`;
    const file = formData.get(fieldName);
    if (!(file instanceof File) || file.size === 0) {
      return errorJson(
        400,
        "INVALID_REQUEST",
        `Missing rendered image for page ${pageMeta.pageNumber} ('${fieldName}').`,
      );
    }

    if (file.size > MAX_PAGE_IMAGE_BYTES) {
      return errorJson(
        400,
        "INVALID_REQUEST",
        `Page ${pageMeta.pageNumber} image exceeds the 20 MB server limit.`,
      );
    }

    const mime = file.type.trim().toLowerCase();
    if (
      mime !== "image/png" &&
      mime !== "image/jpeg" &&
      mime !== "image/webp"
    ) {
      return errorJson(
        400,
        "INVALID_REQUEST",
        `Unsupported image MIME type '${file.type || "unknown"}' for page ${pageMeta.pageNumber}.`,
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasValidImageMagic(bytes, mime)) {
      return errorJson(
        400,
        "INVALID_REQUEST",
        `Server signature check failed for page ${pageMeta.pageNumber} image.`,
      );
    }

    const base64Data = Buffer.from(bytes).toString("base64");
    imageParts.push({ text: `--- Artwork Page ${pageMeta.pageNumber} ---` });
    imageParts.push(createImagePart(base64Data, mime));
  }

  try {
    const { model } = getGeminiConfig();
    const userPrompt = buildArtworkIntelligenceUserPrompt({
      productName: payload.productName,
      sku: payload.sku,
      targetMarket: payload.targetMarket,
      pages: payload.pages,
      nativeTextBlocks: payload.nativeTextBlocks,
      ocrBlocks: payload.ocrBlocks,
    });

    const geminiResponse = await generateValidatedJson({
      systemInstruction: ARTWORK_INTELLIGENCE_SYSTEM_PROMPT,
      contents: [
        {
          role: "user",
          parts: [...imageParts, { text: userPrompt }],
        },
      ],
      schema: GeminiArtworkIntelligenceResponseSchema,
      temperature: 0.1,
      maxRetries: 1,
    });

    const normalized = normalizeArtworkIntelligenceResult({
      gemini: geminiResponse,
      pageCount: payload.pages.length,
      nativeTextBlocks: payload.nativeTextBlocks,
      ocrBlocks: payload.ocrBlocks,
    });

    return NextResponse.json({
      ok: true,
      data: {
        elements: normalized.elements,
        panels: normalized.panels,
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
    const isRateLimit = /429|quota|rate limit/i.test(message);
    return errorJson(
      isRateLimit ? 429 : 502,
      isRateLimit ? "RATE_LIMIT" : "GEMINI_API_ERROR",
      message,
    );
  }
}
