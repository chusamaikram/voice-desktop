export type TranscriptSegment = { text: string; isFinal: boolean };

export type UpstreamHandlers = {
  onOpen: () => void;
  onSegment: (segment: TranscriptSegment) => void;
  /** Upstream finished (after CloseStream) or dropped. Called exactly once. */
  onClose: (error?: Error) => void;
};

export type UpstreamOptions = { sampleRate: number; language: string };

/** One live speech-to-text stream to a provider. Audio is linear16 mono. */
export interface SttUpstream {
  sendAudio(chunk: Buffer): void;
  /** Flush remaining audio, deliver final results, then close (onClose fires). */
  finish(): void;
  /** Drop immediately; onClose still fires. */
  abort(): void;
}

export type SttUpstreamFactory = (opts: UpstreamOptions, handlers: UpstreamHandlers) => SttUpstream;
