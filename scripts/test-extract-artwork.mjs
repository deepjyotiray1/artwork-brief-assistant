import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

const ArtworkElementSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  text: z.string(),
  region: z.string().min(1),
  bbox: z
    .object({
      x: z.number().min(0).max(1),
      y: z.number().min(0).max(1),
      width: z.number().min(0).max(1),
      height: z.number().min(0).max(1),
    })
    .optional(),
  confidence: z.number().min(0).max(1),
});

const ExtractArtworkSuccessSchema = z.object({
  ok: z.literal(true),
  step: z.literal("extract-artwork"),
  data: z.object({
    elements: z.array(ArtworkElementSchema),
  }),
});

function resolveSampleImage(argPath) {
  if (argPath) {
    return path.resolve(process.cwd(), argPath);
  }
  const samplesDir = path.join(PROJECT_ROOT, "samples");
  if (!fs.existsSync(samplesDir)) {
    throw new Error(`Samples directory not found: ${samplesDir}`);
  }
  const files = fs
    .readdirSync(samplesDir)
    .filter((name) => /\.(png|jpe?g|webp)$/i.test(name))
    .sort();
  if (files.length === 0) {
    throw new Error(`No PNG/JPEG/WebP image found in ${samplesDir}`);
  }
  return path.join(samplesDir, files[0]);
}

function inferMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  throw new Error(`Unsupported file extension: ${ext}`);
}

async function main() {
  const imagePath = resolveSampleImage(process.argv[2]);
  const mimeType = inferMimeType(imagePath);
  const baseUrl = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
  const endpoint = `${baseUrl}/api/extract-artwork`;

  const fileBytes = fs.readFileSync(imagePath);
  const formData = new FormData();
  formData.append(
    "image",
    new Blob([fileBytes], { type: mimeType }),
    path.basename(imagePath),
  );
  formData.append(
    "packContext",
    "Granola pouch artwork containing front, side gusset, and back panels.",
  );

  console.log(`Uploading ${path.relative(PROJECT_ROOT, imagePath)} (${mimeType}) -> ${endpoint}`);

  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      body: formData,
    });
  } catch (err) {
    console.error(
      `Failed to connect to ${endpoint}. Start the Next.js server first (npm run dev).\n`,
      err instanceof Error ? err.message : err,
    );
    process.exit(1);
  }

  const payload = await response.json();
  if (!response.ok || !payload?.ok) {
    console.error(`API returned HTTP ${response.status}:`, JSON.stringify(payload, null, 2));
    process.exit(1);
  }

  const parsed = ExtractArtworkSuccessSchema.safeParse(payload);
  if (!parsed.success) {
    console.error("Response failed client-side Zod validation:", parsed.error.flatten());
    process.exit(1);
  }

  const { elements } = parsed.data.data;
  console.log(`\nExtracted ${elements.length} artwork elements (validated with Zod):\n`);
  for (const el of elements) {
    const preview = el.text.replace(/\s+/g, " ").trim();
    console.log(
      `- [${el.id}] ${el.label} | ${el.region} | conf=${el.confidence.toFixed(2)} | ${JSON.stringify(preview)}`,
    );
  }

  const lowConfidence = elements.filter((el) => el.confidence < 0.7);
  if (lowConfidence.length > 0) {
    console.log(`\nLow-confidence elements (< 0.70): ${lowConfidence.length}`);
  }
}

main();
