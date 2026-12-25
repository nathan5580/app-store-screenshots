import sharp from "sharp";
import { EXPORT_SIZES, EXPORT_SIZES_LANDSCAPE } from "@/lib/constants";

export const runtime = "nodejs";
const maxSize = 32 * 1024 * 1024;
const sizes = [...Object.values(EXPORT_SIZES), ...Object.values(EXPORT_SIZES_LANDSCAPE)].flat();

// Chromium may store a fully opaque canvas in an RGBA PNG. Validate the real
// pixels here, then encode a three-channel sRGB file without any alpha channel.
// The local server never persists the submitted bitmap.
export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "image/png") {
    return new Response("A PNG is required.", { status: 415 });
  }
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 20 || length > maxSize) {
    return new Response("Missing or excessive PNG size.", { status: 413 });
  }
  try {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== length) return new Response("Incomplete PNG.", { status: 400 });
    const input = sharp(bytes, { limitInputPixels: 6_000_000, failOn: "warning" });
    const { width, height, format, pages, hasAlpha } = await input.metadata();
    if (format !== "png" || (pages || 1) !== 1 || !sizes.some(s => s?.w === width && s?.h === height)) {
      return new Response("Invalid store format or dimensions.", { status: 422 });
    }
    if (hasAlpha && !(await input.stats()).isOpaque) {
      return new Response("The slide contains transparent pixels.", { status: 422 });
    }
    const png = await input.toColourspace("srgb").removeAlpha().png({ compressionLevel: 6 }).toBuffer();
    return new Response(new Uint8Array(png), { headers: {
      "Content-Type": "image/png", "Cache-Control": "no-store",
      "X-Image-Size": width + "x" + height,
    }});
  } catch {
    return new Response("Unreadable image. Check the original screenshot.", { status: 422 });
  }
}
