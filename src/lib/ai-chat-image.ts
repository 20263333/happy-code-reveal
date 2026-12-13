import { z } from "zod";
import type { OpenAIChatMessage } from "@lovable.dev/ai-gateway";

export const CHAT_IMAGE_BYTES = 1024 * 1024;
export const CHAT_UPLOAD_BYTES = 6 * 1024 * 1024;
const PREFIX = "BINO_CHAT_IMAGE_V1:";
export const chatImageSchema = z
  .object({
    name: z.string().max(160),
    url: z
      .string()
      .max(Math.ceil(CHAT_IMAGE_BYTES / 3) * 4 + 64)
      .refine((url) => {
        const match = url.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
        if (!match) return false;
        try {
          const bytes = atob(match[2]);
          if (bytes.length < 64 || bytes.length > CHAT_IMAGE_BYTES) return false;
          return match[1] === "png"
            ? bytes.startsWith("\x89PNG\r\n\x1a\n")
            : match[1] === "jpeg"
              ? bytes.startsWith("\xff\xd8\xff")
              : bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP";
        } catch {
          return false;
        }
      }, "Сурат нодуруст аст ё аз 1 МБ калон аст"),
  })
  .strict();
export type ChatImage = z.infer<typeof chatImageSchema>;
export const chatSendSchema = z
  .object({
    text: z.string().trim().max(4000),
    images: z.array(chatImageSchema).max(1).default([]),
    currentProjectId: z.string().uuid().optional().nullable(),
    currentPath: z.string().max(300).optional().nullable(),
  })
  .refine((data) => !!data.text || data.images.length > 0, "Паём ё сурат илова кунед");
export function encodeChatContent(text: string, images: ChatImage[]): string {
  return images.length ? PREFIX + JSON.stringify({ text, images }) : text;
}
export function decodeChatContent(content: string): { text: string; images: ChatImage[] } {
  if (content.startsWith(PREFIX)) {
    try {
      return z
        .object({ text: z.string().max(4000), images: z.array(chatImageSchema).max(1) })
        .parse(JSON.parse(content.slice(PREFIX.length)));
    } catch {
      /* Legacy text must remain readable. */
    }
  }
  return { text: content, images: [] };
}
export function imageChatMessage(content: string, includeImage = true): OpenAIChatMessage {
  const { text, images } = decodeChatContent(content);
  return {
    role: "user",
    content:
      includeImage && images.length
        ? [
            { type: "text", text: text || "Ин суратро дида, мушкил ва роҳи ҳалли онро фаҳмон." },
            ...images.map((image) => ({
              type: "image_url" as const,
              image_url: { url: image.url, detail: "high" as const },
            })),
          ]
        : text || "[Сурати паёми пешина]",
  };
}
/** Large uploads are resized locally; the original file never leaves the browser. */
export async function prepareChatImage(file: {
  url: string;
  filename?: string;
}): Promise<ChatImage> {
  const image = new Image();
  image.src = file.url;
  await image.decode();
  const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Суратро омода кардан нашуд");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.9, 0.75, 0.6]) {
    const parsed = chatImageSchema.safeParse({
      name: (file.filename || "Сурат").slice(0, 160),
      url: canvas.toDataURL("image/jpeg", quality),
    });
    if (parsed.success) return parsed.data;
  }
  throw new Error("Сурат хеле калон аст. Сурати хурдтар фиристед.");
}
