import type { TranscriptSegment } from './stt.types.js';

/** Joins Deepgram final segments plus the latest interim into display text. */
export class TranscriptAssembler {
  private finals: string[] = [];
  private interim = '';

  add(segment: TranscriptSegment): void {
    const text = segment.text.trim();
    if (segment.isFinal) {
      if (text) this.finals.push(text);
      this.interim = '';
    } else {
      this.interim = text;
    }
  }

  /** Locked text: Deepgram finals only. Never changes, only grows. */
  stable(): string {
    return this.finals.join(' ');
  }

  /** Latest interim guess; may still change. */
  currentInterim(): string {
    return this.interim;
  }

  /** Finals plus current interim, for live preview. */
  preview(): string {
    return [...this.finals, this.interim].filter(Boolean).join(' ');
  }

  /**
   * Text to insert. Includes a trailing interim that never became final
   * (e.g. upstream dropped) so dictated words are not lost.
   */
  final(): string {
    return this.preview();
  }
}
