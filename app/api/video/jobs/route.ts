import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db";
import { creditLedger, videoJobs } from "@/db/schema";
import { auth } from "@/lib/auth";
import { calculateCreditsCost, getUserCredits } from "@/lib/credits";
import { createVideoTask } from "@/lib/dashscope";
import { pruneUserSavedVideos } from "@/lib/video-retention";
import { VIDEO_AUDIO_SETTINGS, VIDEO_MODES, VIDEO_RATIOS, VIDEO_RESOLUTIONS, type VideoMedia } from "@/lib/video-models";

const mediaSchema = z.object({
  type: z.enum(["first_frame", "reference_image", "video"]),
  url: z.string().url(),
});

const createJobSchema = z.object({
  mode: z.enum(VIDEO_MODES).default("image"),
  prompt: z.string().min(1).max(2500),
  imageUrl: z.string().url().optional(),
  media: z.array(mediaSchema).optional(),
  resolution: z.enum(VIDEO_RESOLUTIONS).default("1080P"),
  ratio: z.enum(VIDEO_RATIOS).optional(),
  duration: z.number().int().min(3).max(15).default(5),
  watermark: z.boolean().default(true),
  audioSetting: z.enum(VIDEO_AUDIO_SETTINGS).default("auto"),
  seed: z.number().int().min(0).max(2147483647).optional(),
});

function normalizeMedia(payload: z.infer<typeof createJobSchema>): VideoMedia[] {
  if (payload.media) {
    return payload.media;
  }

  if (payload.imageUrl) {
    return [{ type: "first_frame", url: payload.imageUrl }];
  }

  return [];
}

function validateMedia(mode: z.infer<typeof createJobSchema>["mode"], media: VideoMedia[]) {
  if (mode === "text") {
    return media.length === 0 ? null : "文生视频不需要上传媒体素材";
  }

  if (mode === "image") {
    return media.length === 1 && media[0].type === "first_frame" ? null : "图生视频需要 1 张首帧图";
  }

  if (mode === "reference") {
    return media.length >= 1 && media.length <= 9 && media.every((item) => item.type === "reference_image")
      ? null
      : "参考生视频需要 1-9 张参考图";
  }

  const videoCount = media.filter((item) => item.type === "video").length;
  const referenceCount = media.filter((item) => item.type === "reference_image").length;
  const validTypes = media.every((item) => item.type === "video" || item.type === "reference_image");
  return videoCount === 1 && referenceCount <= 5 && validTypes ? null : "视频编辑需要 1 个视频，可选 0-5 张参考图";
}

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  await pruneUserSavedVideos(session.user.id);

  const parsed = createJobSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "参数错误" }, { status: 400 });
  }

  const payload = parsed.data;
  const media = normalizeMedia(payload);
  const mediaError = validateMedia(payload.mode, media);
  if (mediaError) {
    return NextResponse.json({ error: mediaError }, { status: 400 });
  }

  const cost = calculateCreditsCost(payload.duration, payload.resolution);
  const balance = await getUserCredits(session.user.id);
  if (balance < cost) {
    return NextResponse.json({ error: "点数不足，请先购买点数包" }, { status: 402 });
  }

  const hold = await db
    .insert(creditLedger)
    .values({
      userId: session.user.id,
      amount: -cost,
      reason: "VIDEO_HOLD",
      metadata: JSON.stringify({
        mode: payload.mode,
        resolution: payload.resolution,
        ratio: payload.ratio,
        duration: payload.duration,
      }),
    })
    .returning({ id: creditLedger.id });

  const inserted = await db
    .insert(videoJobs)
    .values({
      userId: session.user.id,
      generationMode: payload.mode,
      prompt: payload.prompt,
      inputImageUrl: media[0]?.url ?? null,
      inputMedia: JSON.stringify(media),
      resolution: payload.resolution,
      ratio: payload.ratio,
      duration: payload.duration,
      watermark: payload.watermark,
      audioSetting: payload.mode === "edit" ? payload.audioSetting : null,
      seed: payload.seed,
      creditsCost: cost,
      holdLedgerId: hold[0].id,
      status: "PENDING",
    })
    .returning({ id: videoJobs.id });

  try {
    const task = await createVideoTask({ ...payload, media });
    await db
      .update(videoJobs)
      .set({
        providerTaskId: task.taskId,
        providerStatus: task.taskStatus,
        status: task.taskStatus as "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELED" | "UNKNOWN",
      })
      .where(eq(videoJobs.id, inserted[0].id));
  } catch (error) {
    await db.insert(creditLedger).values({
      userId: session.user.id,
      amount: cost,
      reason: "VIDEO_REFUND",
      referenceId: inserted[0].id,
      metadata: JSON.stringify({
        reason: "CREATE_TASK_FAILED",
        message: error instanceof Error ? error.message : "unknown",
      }),
    });

    await db
      .update(videoJobs)
      .set({
        status: "FAILED",
        providerErrorMessage: error instanceof Error ? error.message : "创建任务失败",
      })
      .where(eq(videoJobs.id, inserted[0].id));
  }

  const job = await db.query.videoJobs.findFirst({
    where: eq(videoJobs.id, inserted[0].id),
  });

  return NextResponse.json({ job });
}
