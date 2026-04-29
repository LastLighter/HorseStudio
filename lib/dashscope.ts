import { getEnv } from "@/lib/env";
import type { VideoAudioSetting, VideoMedia, VideoMode, VideoRatio, VideoResolution } from "@/lib/video-models";

const env = getEnv();
const baseUrl = env.DASHSCOPE_BASE_URL.replace(/\/$/, "");

const modelByMode: Record<VideoMode, string> = {
  image: "happyhorse-1.0-i2v",
  text: "happyhorse-1.0-t2v",
  reference: "happyhorse-1.0-r2v",
  edit: "happyhorse-1.0-video-edit",
};

type CreateTaskInput = {
  mode: VideoMode;
  prompt: string;
  media: VideoMedia[];
  resolution: VideoResolution;
  duration: number;
  watermark: boolean;
  ratio?: VideoRatio;
  audioSetting?: VideoAudioSetting;
  seed?: number;
};

function buildTaskBody(input: CreateTaskInput) {
  return {
    model: modelByMode[input.mode],
    input: {
      prompt: input.prompt,
      ...(input.mode === "text" ? {} : { media: input.media }),
    },
    parameters: {
      resolution: input.resolution,
      ...(input.mode === "edit" ? {} : { duration: input.duration }),
      ...(["text", "reference"].includes(input.mode) && input.ratio ? { ratio: input.ratio } : {}),
      ...(input.mode === "edit" && input.audioSetting ? { audio_setting: input.audioSetting } : {}),
      watermark: input.watermark,
      seed: input.seed,
    },
  };
}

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
      body: JSON.stringify(buildTaskBody(input)),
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
