// The sizes and JPEG qualities to try, biggest first, until a thumbnail fits what the phone can take.

export interface ThumbnailStep {
  /** Thumbnail width in pixels. The height follows from the page's aspect ratio. */
  readonly width: number;
  /** JPEG quality, in (0, 1]. */
  readonly quality: number;
}

/**
 * Longest data URL we will send, in characters. The limit is on the string that travels to the phone.
 * 40 000 characters is under 40 KB whether a KB is 1000 or 1024 bytes.
 */
export const THUMBNAIL_MAX_CHARS = 40_000;

export const THUMBNAIL_LADDER: readonly ThumbnailStep[] = [
  { width: 320, quality: 0.7 },
  { width: 320, quality: 0.5 },
  { width: 240, quality: 0.5 },
  { width: 240, quality: 0.35 },
  { width: 180, quality: 0.35 },
  { width: 120, quality: 0.3 },
  { width: 80, quality: 0.3 },
];
