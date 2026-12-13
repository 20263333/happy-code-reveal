import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { welcomeText, welcomeVoice, WELCOME_VOICES_APPROVED } from "./ai-welcome";

export const getAiWelcome = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("profiles")
      .select("fullname, welcome_gender").eq("id", context.userId).maybeSingle();
    if (error) throw new Error("Номи корбар дастрас нашуд");
    const text = welcomeText(data?.fullname);
    if (!text) return null;
    const voice = welcomeVoice(data?.welcome_gender);
    // Unknown gender is never guessed from the name. No rejected or unapproved audio.
    if (!voice || !WELCOME_VOICES_APPROVED) return { text, base64: null, mime: "audio/mpeg" };
    try {
      const { generateSpeech } = await import("@lovable.dev/ai-gateway");
      const audio = await generateSpeech({
        model: "elevenlabs/eleven_v3",
        voice_id: voice,
        text: `[warmly] ${text}`,
        voice_settings: { stability: 0.5, speed: 0.85 },
        output_format: "mp3_44100_128",
      });
      const bytes = new Uint8Array(await (await audio.blob()).arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return { text, base64: btoa(binary), mime: "audio/mpeg" };
    } catch (error) {
      const { GatewayError } = await import("@lovable.dev/ai-gateway");
      console.warn("[ai-welcome]", error instanceof GatewayError ? error.code : "speech-failed");
      // A failed greeting must never block entry or replay a billed request.
      return { text, base64: null, mime: "audio/mpeg" };
    }
  });