import { and, desc, eq, gt, isNotNull, lt } from "drizzle-orm";

import { db } from "@/db";
import { videoJobs } from "@/db/schema";
import { deleteObjectFromR2 } from "@/lib/r2";
import { MAX_SAVED_VIDEOS_PER_USER } from "@/lib/video-policy";

type StoredVideoJob = {
  id: string;
  resultVideoUrl: string | null;
  videoExpiresAt: Date | null;
};

async function clearSavedVideos(jobs: StoredVideoJob[]) {
  await Promise.allSettled(
    jobs.map((job) => deleteObjectFromR2(`videos/${job.id}.mp4`)),
  );

  await Promise.all(
    jobs.map((job) =>
      db
        .update(videoJobs)
        .set({
          resultVideoUrl: null,
          videoExpiresAt: null,
          updatedAt: new Date(),
        })
        .where(eq(videoJobs.id, job.id)),
    ),
  );
}

export async function pruneUserSavedVideos(userId: string) {
  const now = new Date();
  const expired = await db.query.videoJobs.findMany({
    where: and(
      eq(videoJobs.userId, userId),
      isNotNull(videoJobs.resultVideoUrl),
      lt(videoJobs.videoExpiresAt, now),
    ),
    columns: {
      id: true,
      resultVideoUrl: true,
      videoExpiresAt: true,
    },
  });

  if (expired.length > 0) {
    await clearSavedVideos(expired);
  }

  const saved = await db.query.videoJobs.findMany({
    where: and(
      eq(videoJobs.userId, userId),
      isNotNull(videoJobs.resultVideoUrl),
      gt(videoJobs.videoExpiresAt, now),
    ),
    orderBy: [desc(videoJobs.createdAt)],
    columns: {
      id: true,
      resultVideoUrl: true,
      videoExpiresAt: true,
    },
  });

  const overflow = saved.slice(MAX_SAVED_VIDEOS_PER_USER);
  if (overflow.length > 0) {
    await clearSavedVideos(overflow);
  }
}

export function publicVideoJobsWhere(userId: string) {
  return and(
    eq(videoJobs.userId, userId),
    isNotNull(videoJobs.resultVideoUrl),
    gt(videoJobs.videoExpiresAt, new Date()),
  );
}
