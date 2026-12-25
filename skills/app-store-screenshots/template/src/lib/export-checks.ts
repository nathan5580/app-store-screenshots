import type { Device, Slide } from "./types";

export function exportInputs(
  device: Device, slides: Slide[], locales: string[], icon?: string,
): string[] {
  if (!slides.length || !locales.length) throw new Error("Choose at least one screen and one locale.");
  if (new Set(locales).size !== locales.length ||
      locales.some(tag => !/^[a-zA-Z0-9]+(?:[-_][a-zA-Z0-9]+)*$/.test(tag))) {
    throw new Error("Every locale needs a unique language tag.");
  }
  const paths = new Set<string>();
  for (const [index, slide] of slides.entries()) {
    if (device === "feature-graphic" || slide.layout === "feature-graphic") {
      if (icon) paths.add(icon);
      continue;
    }
    if (slide.layout === "no-device") continue;
    if (device === "iphone") paths.add("/mockup.png");
    const screens = slide.layout === "two-devices"
      ? [slide.screenshot, slide.screenshotSecondary] : [slide.screenshot];
    for (const [slot, value] of screens.entries()) {
      if (!value?.trim()) {
        throw new Error("Screen " + (index + 1) + " needs a " + (slot === 0 ? "primary" : "second") + " screenshot.");
      }
      for (const locale of locales) paths.add(value.replaceAll("{locale}", locale));
    }
  }
  return [...paths];
}

export async function decodeImage(image: HTMLImageElement): Promise<void> {
  const name = image.src.startsWith("data:") ? "embedded image" : image.getAttribute("src");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      image.decode(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Image timeout")), 20000);
      }),
    ]);
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Empty image");
  } catch {
    throw new Error("Unable to decode " + (name || "an image") + ".");
  } finally {
    clearTimeout(timer);
  }
}

// A large canvas can silently return data:, a smaller bitmap, or a single
// colour. Read the actual result before letting it into a store archive.
export async function checkedPng(data: string, width: number, height: number) {
  const prefix = "data:image/png;base64,";
  if (!data.startsWith(prefix)) throw new Error("The browser did not produce a PNG.");
  const output = new Image();
  output.src = data;
  await decodeImage(output);
  if (output.naturalWidth !== width || output.naturalHeight !== height) {
    throw new Error("Expected " + width + "×" + height + ", got " + output.naturalWidth + "×" + output.naturalHeight + ".");
  }
  const thumb = document.createElement("canvas");
  thumb.width = thumb.height = 96;
  const ctx = thumb.getContext("2d");
  if (!ctx) throw new Error("Could not verify the rendered pixels.");
  ctx.drawImage(output, 0, 0, 96, 96);
  const bytes = ctx.getImageData(0, 0, 96, 96).data;
  let varied = false;
  for (let i = 0; i < bytes.length; i += 4) {
    if (bytes[i + 3] !== 255) throw new Error("The rendered slide has transparent areas.");
    if (bytes[i] !== bytes[0] || bytes[i + 1] !== bytes[1] || bytes[i + 2] !== bytes[2]) varied = true;
  }
  if (!varied) throw new Error("The rendered slide is blank.");
  const raw = atob(data.slice(prefix.length));
  const body = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) body[i] = raw.charCodeAt(i);
  const response = await fetch("/api/store-png", {
    method: "POST", headers: { "Content-Type": "image/png" }, body,
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error((await response.text()).slice(0, 130) || "PNG verification failed.");
  if (response.headers.get("X-Image-Size") !== width + "x" + height ||
      response.headers.get("Content-Type") !== "image/png") {
    throw new Error("Missing or invalid PNG verification response.");
  }
  const bytesOut = new Uint8Array(await response.arrayBuffer());
  if (bytesOut.length < 33 || bytesOut[0] !== 137 || bytesOut[25] !== 2) throw new Error("Expected an opaque RGB PNG.");
  return bytesOut;
}
