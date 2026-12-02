import {
  GoogleGenAI,
  createPartFromBase64,
  type Content,
  type Part,
} from "@google/genai";
import { z } from "zod";

export interface GeminiConfig {
  apiKey: string;
  model: string;
}

export class MissingGeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingGeminiConfigError";
  }
}

export class LlmValidationError extends Error {
  readonly details: unknown;

  constructor(message: string, details?: unknown) {
    super(message);
    this.name = "LlmValidationError";
    this.details = details;
  }
}

/**
 * Reads and validates Gemini configuration from environment variables.
 * Throws MissingGeminiConfigError if GEMINI_API_KEY or GEMINI_MODEL is missing.
 */
export function getGeminiConfig(): GeminiConfig {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim();

  if (!apiKey) {
    throw new MissingGeminiConfigError(
      "Missing required environment variable: GEMINI_API_KEY",
    );
  }
  if (!model) {
    throw new MissingGeminiConfigError(
      "Missing required environment variable: GEMINI_MODEL",
    );
  }

  return { apiKey, model };
}

/**
 * Creates a configured GoogleGenAI client instance.
 */
export function createGeminiClient(apiKey?: string): GoogleGenAI {
  const key = apiKey ?? getGeminiConfig().apiKey;
  return new GoogleGenAI({ apiKey: key });
}

/**
 * Builds a Gemini Part from an inline base64-encoded image buffer.
 */
export function createImagePart(base64Data: string, mimeType: string): Part {
  return createPartFromBase64(base64Data, mimeType);
}

export interface GenerateStructuredOptions<TSchema extends z.ZodTypeAny> {
  systemInstruction: string;
  contents: Content[];
  schema: TSchema;
  temperature?: number;
  /** Number of validation-failure retries after the initial attempt (defaults to 1). */
  maxRetries?: number;
}

/**
 * Calls the Gemini model configured via GEMINI_MODEL / GEMINI_API_KEY,
 * requests JSON matching the Zod schema, validates with Zod, and retries
 * once (by default) if JSON parsing or Zod validation fails.
 */
export async function generateValidatedJson<TSchema extends z.ZodTypeAny>(
  options: GenerateStructuredOptions<TSchema>,
): Promise<z.infer<TSchema>> {
  const { apiKey, model } = getGeminiConfig();
  const ai = createGeminiClient(apiKey);
  const responseJsonSchema = z.toJSONSchema(options.schema);
  const maxRetries = options.maxRetries ?? 1;

  let conversation: Content[] = [...options.contents];
  let lastValidationDetails: unknown = undefined;
  let lastErrorMessage = "Gemini response failed validation.";

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await ai.models.generateContent({
      model,
      contents: conversation,
      config: {
        systemInstruction: options.systemInstruction,
        temperature: options.temperature ?? 0.1,
        responseMimeType: "application/json",
        responseJsonSchema,
      },
    });

    const rawText = response.text?.trim() ?? "";
    if (!rawText) {
      lastErrorMessage = "Gemini returned an empty response body.";
      lastValidationDetails = { attempt: attempt + 1, reason: "empty_response" };
      if (attempt < maxRetries) {
        conversation = [
          ...conversation,
          {
            role: "user",
            parts: [
              {
                text: "Your previous response was empty. Return ONLY valid JSON matching the required schema.",
              },
            ],
          },
        ];
        continue;
      }
      break;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch (parseErr) {
      lastErrorMessage = "Gemini returned invalid JSON.";
      lastValidationDetails = {
        attempt: attempt + 1,
        parseError: parseErr instanceof Error ? parseErr.message : String(parseErr),
      };
      if (attempt < maxRetries) {
        conversation = [
          ...conversation,
          { role: "model", parts: [{ text: rawText }] },
          {
            role: "user",
            parts: [
              {
                text: `Your previous output was not valid JSON (${lastErrorMessage}). Return ONLY strictly valid JSON matching the schema. Do not invent any new elements.`,
              },
            ],
          },
        ];
        continue;
      }
      break;
    }

    const validated = options.schema.safeParse(parsedJson);
    if (validated.success) {
      return validated.data;
    }

    lastErrorMessage = "Gemini JSON failed Zod schema validation.";
    lastValidationDetails = validated.error.flatten();

    if (attempt < maxRetries) {
      conversation = [
        ...conversation,
        { role: "model", parts: [{ text: rawText }] },
        {
          role: "user",
          parts: [
            {
              text: [
                "Your previous JSON failed schema validation with these errors:",
                JSON.stringify(validated.error.issues, null, 2),
                "Fix the JSON structure and types so it strictly satisfies the schema. Never invent elements; lower confidence if unsure.",
              ].join("\n\n"),
            },
          ],
        },
      ];
    }
  }

  throw new LlmValidationError(lastErrorMessage, lastValidationDetails);
}
