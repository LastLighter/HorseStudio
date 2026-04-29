import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

import { db } from "@/db";
import { creditLedger, videoJobs } from "@/db/schema";
import { auth } from "@/lib/auth";
import { calculateCreditsCost, getUserCredits } from "@/lib/credits";
import { createVideoTask } from "@/lib/dashscope";
import { pruneUserSavedVideos } from "@/lib/video-retention";

const createJobSchema = z.object({
  prompt: z.string().min(1).max(2500),
  imageUrl: z.string().url(),
  resolution: z.enum(["720P", "1080P"]).default("1080P"),
  duration: z.number().int().min(3).max(15).default(5),
  watermark: z.boolean().default(true),
  seed: z.number().int().min(0).max(2147483647).optional(),
});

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
      metadata: JSON.stringify({ resolution: payload.resolution, duration: payload.duration }),
    })
    .returning({ id: creditLedger.id });

  const inserted = await db
    .insert(videoJobs)
    .values({
      userId: session.user.id,
      prompt: payload.prompt,
      inputImageUrl: payload.imageUrl,
      resolution: payload.resolution,
      duration: payload.duration,
      watermark: payload.watermark,
      seed: payload.seed,
      creditsCost: cost,
      holdLedgerId: hold[0].id,
      status: "PENDING",
    })
    .returning({ id: videoJobs.id });

  try {
    const task = await createVideoTask(payload);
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
