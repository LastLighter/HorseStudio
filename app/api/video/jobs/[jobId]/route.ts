import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/db";
import { creditLedger, videoJobs } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getVideoTask } from "@/lib/dashscope";
import { uploadBufferToR2 } from "@/lib/r2";
import { getVideoExpiresAt } from "@/lib/video-policy";
import { pruneUserSavedVideos } from "@/lib/video-retention";

async function persistVideo(sourceUrl: string, jobId: string) {
  const response = await fetch(sourceUrl);
  if (!response.ok) {
    throw new Error("下载结果视频失败");
  }
  const buf = Buffer.from(await response.arrayBuffer());
  return uploadBufferToR2(`videos/${jobId}.mp4`, buf, "video/mp4");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const params = await context.params;
  await pruneUserSavedVideos(session.user.id);

  const job = await db.query.videoJobs.findFirst({
    where: and(eq(videoJobs.id, params.jobId), eq(videoJobs.userId, session.user.id)),
  });

  if (!job) {
    return NextResponse.json({ error: "任务不存在" }, { status: 404 });
  }

  if (!job.providerTaskId || ["SUCCEEDED", "FAILED", "CANCELED"].includes(job.status)) {
    return NextResponse.json({ job });
  }

  try {
    const remote = await getVideoTask(job.providerTaskId);
    let resultVideoUrl = job.resultVideoUrl;
    let videoExpiresAt = job.videoExpiresAt;

    if (remote.status === "SUCCEEDED" && remote.videoUrl && !resultVideoUrl) {
      resultVideoUrl = await persistVideo(remote.videoUrl, job.id);
      videoExpiresAt = getVideoExpiresAt();
    }

    await db
      .update(videoJobs)
      .set({
        providerStatus: remote.status,
        status: remote.status as "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELED" | "UNKNOWN",
        temporaryVideoUrl: remote.videoUrl ?? job.temporaryVideoUrl,
        resultVideoUrl,
        videoExpiresAt,
        providerErrorCode: remote.errorCode,
        providerErrorMessage: remote.errorMessage,
        updatedAt: new Date(),
      })
      .where(eq(videoJobs.id, job.id));

    await pruneUserSavedVideos(session.user.id);

    const latest = await db.query.videoJobs.findFirst({
      where: eq(videoJobs.id, job.id),
    });
    return NextResponse.json({ job: latest });
  } catch (error) {
    await db
      .update(videoJobs)
      .set({
        status: "FAILED",
        providerErrorMessage: error instanceof Error ? error.message : "轮询失败",
        updatedAt: new Date(),
      })
      .where(eq(videoJobs.id, job.id));

    await db.insert(creditLedger).values({
      userId: session.user.id,
      amount: job.creditsCost,
      reason: "VIDEO_REFUND",
      referenceId: job.id,
      metadata: JSON.stringify({ reason: "POLL_FAILED" }),
    });

    const latest = await db.query.videoJobs.findFirst({
      where: eq(videoJobs.id, job.id),
    });
    return NextResponse.json({ job: latest });
  }
}
