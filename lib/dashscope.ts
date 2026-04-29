import { getEnv } from "@/lib/env";

const env = getEnv();
const baseUrl = env.DASHSCOPE_BASE_URL.replace(/\/$/, "");

type CreateTaskInput = {
  prompt: string;
  imageUrl: string;
  resolution: "720P" | "1080P";
  duration: number;
  watermark: boolean;
  seed?: number;
};

export async function createVideoTask(input: CreateTaskInput) {
  const response = await fetch(
    `${baseUrl}/api/v1/services/aigc/video-generation/video-synthesis`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.DASHSCOPE_API_KEY}`,
        "X-DashScope-Async": "enable",
      },
      body: JSON.stringify({
        model: "happyhorse-1.0-i2v",
        input: {
          prompt: input.prompt,
          media: [{ type: "first_frame", url: input.imageUrl }],
        },
        parameters: {
          resolution: input.resolution,
          duration: input.duration,
          watermark: input.watermark,
          seed: input.seed,
        },
      }),
    },
  );

  const data = (await response.json()) as {
    output?: { task_id?: string; task_status?: string };
    code?: string;
    message?: string;
  };

  if (!response.ok || !data.output?.task_id) {
    throw new Error(data.message ?? "创建视频任务失败");
  }

  return {
    taskId: data.output.task_id,
    taskStatus: data.output.task_status ?? "PENDING",
  };
}

export async function getVideoTask(taskId: string) {
  const response = await fetch(`${baseUrl}/api/v1/tasks/${taskId}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${env.DASHSCOPE_API_KEY}`,
    },
  });

  const data = (await response.json()) as {
    output?: {
      task_status?: string;
      video_url?: string;
    };
    code?: string;
    message?: string;
  };

  if (!response.ok) {
    throw new Error(data.message ?? "查询视频任务失败");
  }

  return {
    status: data.output?.task_status ?? "UNKNOWN",
    videoUrl: data.output?.video_url ?? null,
    errorCode: data.code ?? null,
    errorMessage: data.message ?? null,
  };
}
