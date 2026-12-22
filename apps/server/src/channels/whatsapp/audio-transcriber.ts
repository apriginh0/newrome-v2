import { createOpenAI } from "@ai-sdk/openai";
import { transcribe } from "ai";
import { SECRET_NAMES, type SettingsService } from "../../services/settings-service.js";

export interface TranscriptionResult {
  transcribed: boolean;
  text: string | null;
  fallbackToHuman: boolean;
  reason?: string;
}

export type TranscribeFn = (params: { audio: Buffer; apiKey: string }) => Promise<string>;

const defaultTranscribeFn: TranscribeFn = async ({ audio, apiKey }) => {
  const provider = createOpenAI({ apiKey });
  const result = await transcribe({
    model: provider.transcription("whisper-1"),
    audio,
  });
  return result.text.trim();
};

export class AudioTranscriber {
  private readonly transcribeFn: TranscribeFn;

  constructor(
    private readonly settingsService: SettingsService,
    options?: { transcribeFn?: TranscribeFn },
  ) {
    this.transcribeFn = options?.transcribeFn ?? defaultTranscribeFn;
  }

  async transcribeIfEnabled(audioBuffer: Buffer | null): Promise<TranscriptionResult> {
    const settings = this.settingsService.getSettings();
    if (!settings.whatsapp.transcribeAudioEnabled) {
      return {
        transcribed: false,
        text: null,
        fallbackToHuman: true,
        reason: "transcription_disabled",
      };
    }

    if (!audioBuffer || audioBuffer.length === 0) {
      return {
        transcribed: false,
        text: null,
        fallbackToHuman: true,
        reason: "empty_audio",
      };
    }

    const apiKey = this.settingsService.getSecret(SECRET_NAMES.aiApiKey);
    if (settings.ai.provider !== "openai" || !apiKey) {
      return {
        transcribed: false,
        text: null,
        fallbackToHuman: true,
        reason: "provider_not_supported_for_transcription",
      };
    }

    try {
      const text = await this.transcribeFn({ audio: audioBuffer, apiKey });
      if (!text) {
        return {
          transcribed: false,
          text: null,
          fallbackToHuman: true,
          reason: "empty_transcript",
        };
      }
      return { transcribed: true, text, fallbackToHuman: false };
    } catch (error) {
      return {
        transcribed: false,
        text: null,
        fallbackToHuman: true,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
