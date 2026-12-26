import { MAX_IMAGE_BYTES, MAX_IMAGE_SIDE, type ScanResult } from "@/lib/domain/scan";
import { type ApiResult, toResult } from "./api";

/** Longer than the server's own limit (at most 50 seconds), with room for the upload. */
const SEND_MS = 60_000;

/** Longest side at most `max`, never larger than the original. */
export function fitInside(width: number, height: number, max = MAX_IMAGE_SIDE): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/**
 * Redraws the photo as a small JPEG. A redrawn picture carries no EXIF, so no place, time, or device.
 * Null when the file cannot be opened as a picture.
 */
export async function preparePhoto(file: Blob): Promise<Blob | null> {
  let source: ImageBitmap;
  try {
    source = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    const canvas = document.createElement("canvas");
    for (let side = MAX_IMAGE_SIDE; side >= 320; side = Math.round(side * 0.75)) {
      const size = fitInside(source.width, source.height, side);
      Object.assign(canvas, size);
      const c = canvas.getContext("2d");
      if (!c) return null;
      c.imageSmoothingQuality = "high"; // less camera noise: a smaller file and clearer letters
      c.fillStyle = "white"; // behind transparent pictures
      c.fillRect(0, 0, size.width, size.height);
      c.drawImage(source, 0, 0, size.width, size.height);
      for (const quality of [0.7, 0.55]) {
        const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
        if (out && out.type === "image/jpeg" && out.size <= MAX_IMAGE_BYTES) return out;
      }
    }
    return null;
  } finally {
    source.close();
  }
}

/** Sends the prepared photo once. It is never queued: without a connection the scan simply does not happen. */
export async function sendPhoto(photo: Blob, cancel: AbortSignal): Promise<ApiResult<ScanResult>> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), SEND_MS);
  const onCancel = () => stop.abort();
  cancel.addEventListener("abort", onCancel);
  try {
    return await toResult<ScanResult>(await fetch("/api/scan", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "content-type": "image/jpeg" }, body: photo, signal: stop.signal }));
  } catch {
    return { ok: false, status: 0, error: "network" };
  } finally {
    clearTimeout(timer);
    cancel.removeEventListener("abort", onCancel);
  }
}
