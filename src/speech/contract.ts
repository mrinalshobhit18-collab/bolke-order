/** The speech-to-text contract, shared by the server function and the app. */

export const TRANSCRIBE_PATH = '/api/transcribe'

/** The speech provider accepts 30 seconds in one request. This leaves a margin. */
export const MAX_RECORDING_MS = 28_000

/** Far above 28 seconds of compressed audio, and above it as 16 kHz mono WAV. */
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024

/** MIME types without parameters. Chrome records WebM and Safari records MP4. */
export const AUDIO_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav'] as const
export type AudioType = (typeof AUDIO_TYPES)[number]

/** Codes the server function returns as `{ error: { code } }`. */
export type SpeechApiErrorCode =
  | 'bad_request'
  | 'missing_key'
  | 'bad_config'
  | 'quota'
  | 'rate_limited'
  | 'audio_rejected'
  | 'upstream_timeout'
  | 'upstream_error'

/** Codes, not messages: the UI translates them through src/i18n. */
export type SpeechError =
  | { code: 'rate_limited'; retryAfterSeconds: number | null }
  | {
      code:
        | 'unsupported'
        | 'mic_denied'
        | 'no_mic'
        | 'mic_busy'
        | 'recording_failed'
        | 'too_short'
        | 'no_speech'
        | 'offline'
        | 'timeout'
        | 'bad_request'
        | 'missing_key'
        | 'bad_config'
        | 'quota'
        | 'audio_rejected'
        | 'server_error'
    }
