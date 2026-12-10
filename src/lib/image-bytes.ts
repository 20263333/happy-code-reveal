/** Largest photo the app stores from a camera capture. */
export const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
/** Longest base64 text that can still decode to MAX_PHOTO_BYTES (plus a data-URL prefix). */
export const MAX_PHOTO_BASE64_CHARS = Math.ceil(MAX_PHOTO_BYTES / 3) * 4 + 64;

export type CheckedPhoto = { bytes: Uint8Array; mime: "image/jpeg" | "image/png" | "image/webp"; ext: "jpg" | "png" | "webp" };

/**
 * Decodes a base64 photo (with or without a data-URL prefix) and accepts it only when the bytes
 * themselves are a JPEG, PNG or WebP of a sane size. The type is read from the file, never from the caller.
 */
export function checkedPhoto(base64: string): CheckedPhoto {
  const raw = base64.replace(/^data:[^;,]+;base64,/, "");
  if (!raw || raw.length > MAX_PHOTO_BASE64_CHARS || !/^[A-Za-z0-9+/=\s]+$/.test(raw)) throw new Error("Акс нодуруст ё хеле калон аст");
  const bytes = Uint8Array.from(Buffer.from(raw, "base64"));
  if (bytes.length < 64 || bytes.length > MAX_PHOTO_BYTES) throw new Error("Акс нодуруст ё хеле калон аст");
  const at = (index: number) => bytes[index] ?? 0;
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return { bytes, mime: "image/jpeg", ext: "jpg" };
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return { bytes, mime: "image/png", ext: "png" };
  const tag = (from: number) => String.fromCharCode(at(from), at(from + 1), at(from + 2), at(from + 3));
  if (tag(0) === "RIFF" && tag(8) === "WEBP") return { bytes, mime: "image/webp", ext: "webp" };
  throw new Error("Танҳо акси JPEG, PNG ё WebP қабул мешавад");
}
