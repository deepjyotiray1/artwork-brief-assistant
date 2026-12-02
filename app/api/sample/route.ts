import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

/**
 * GET /api/sample
 * Serves the bundled sample granola packaging artwork and product-team email
 * from /samples for the UI "Load sample" button.
 */
export async function GET() {
  try {
    const samplesDir = path.join(process.cwd(), "samples");
    const imageFileName = "granola-pack-sample.png";
    const emailFileName = "email.txt";

    const [imageBuffer, emailText] = await Promise.all([
      fs.readFile(path.join(samplesDir, imageFileName)),
      fs.readFile(path.join(samplesDir, emailFileName), "utf8"),
    ]);

    const mimeType = "image/png";
    const imageDataUrl = `data:${mimeType};base64,${imageBuffer.toString("base64")}`;

    return NextResponse.json({
      ok: true,
      imageDataUrl,
      fileName: imageFileName,
      mimeType,
      emailText,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load sample assets.";
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500 },
    );
  }
}
