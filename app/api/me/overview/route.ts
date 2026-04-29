import { and, desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/db";
import { videoJobs } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getUserCredits } from "@/lib/credits";
import { MAX_SAVED_VIDEOS_PER_USER } from "@/lib/video-policy";
import { pruneUserSavedVideos, publicVideoJobsWhere } from "@/lib/video-retention";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  await pruneUserSavedVideos(session.user.id);

  const [credits, activeJobs, savedJobs] = await Promise.all([
    getUserCredits(session.user.id),
    db.query.videoJobs.findMany({
      where: and(
        eq(videoJobs.userId, session.user.id),
        inArray(videoJobs.status, ["PENDING", "RUNNING", "UNKNOWN"]),
      ),
      orderBy: [desc(videoJobs.createdAt)],
      limit: MAX_SAVED_VIDEOS_PER_USER,
    }),
    db.query.videoJobs.findMany({
      where: publicVideoJobsWhere(session.user.id),
      orderBy: [desc(videoJobs.createdAt)],
      limit: MAX_SAVED_VIDEOS_PER_USER,
    }),
  ]);

  const seen = new Set<string>();
  const jobs = [...activeJobs, ...savedJobs]
    .filter((job) => {
      if (seen.has(job.id)) {
        return false;
      }
      seen.add(job.id);
      return true;
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return NextResponse.json({ credits, jobs });
}
