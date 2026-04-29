export const VIDEO_RETENTION_HOURS = 48;
export const MAX_SAVED_VIDEOS_PER_USER = 3;

const VIDEO_RETENTION_MS = VIDEO_RETENTION_HOURS * 60 * 60 * 1000;

export function getVideoExpiresAt(from = new Date()) {
  return new Date(from.getTime() + VIDEO_RETENTION_MS);
}

export function isVideoExpired(expiresAt: Date | string | null | undefined, now = new Date()) {
  return Boolean(expiresAt && new Date(expiresAt).getTime() <= now.getTime());
}
