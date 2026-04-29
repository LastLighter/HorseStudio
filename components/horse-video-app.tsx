"use client";

import { signIn, signOut, useSession } from "next-auth/react";
import { useMemo, useState } from "react";

import { MAX_SAVED_VIDEOS_PER_USER, VIDEO_RETENTION_HOURS, isVideoExpired } from "@/lib/video-policy";
import {
  VIDEO_RATIOS,
  type VideoAudioSetting,
  type VideoMedia,
  type VideoMode,
  type VideoRatio,
  type VideoResolution,
} from "@/lib/video-models";

type Job = {
  id: string;
  status: string;
  generationMode?: string;
  prompt: string;
  resolution: string;
  ratio: string | null;
  duration: number;
  resultVideoUrl: string | null;
  temporaryVideoUrl: string | null;
  providerErrorMessage: string | null;
  videoExpiresAt: string | null;
  createdAt: string;
};

const packages = [
  { id: "starter", name: "Starter", credits: 60, price: "$9.90" },
  { id: "pro", name: "Pro", credits: 180, price: "$24.90" },
  { id: "studio", name: "Studio", credits: 480, price: "$59.90" },
] as const;

const creationModes = [
  {
    id: "image",
    name: "图生视频",
    description: "上传首帧，让马匹、商品或角色自然动起来",
    prompt: "一匹骏马在黄昏海边奔跑，电影感镜头，低机位跟拍",
  },
  {
    id: "text",
    name: "文生视频",
    description: "只输入文字，直接生成指定比例的视频",
    prompt: "一匹黑马穿过晨雾森林，电影级光影，慢动作跟拍，真实物理运动",
  },
  {
    id: "reference",
    name: "参考生视频",
    description: "上传 1-9 张参考图，用 character1 等指代主体",
    prompt: "character1 在开阔草原奔跑，镜头低角度跟拍，阳光穿过尘土，电影广告质感",
  },
  {
    id: "edit",
    name: "视频编辑",
    description: "上传待编辑视频，可追加参考图做风格或局部替换",
    prompt: "让视频中的马匹换成参考图里的装饰风格，保持原始运动轨迹和镜头节奏",
  },
] as const satisfies ReadonlyArray<{
  id: VideoMode;
  name: string;
  description: string;
  prompt: string;
}>;

const sideNavItems = ["工作台", "探索", "套餐", "任务"];

const toolChips = [
  "镜头运镜",
  "首帧强化",
  "风格模板",
  "广告脚本",
  "批量草稿",
];

const showcaseItems = [
  {
    title: "运动大片",
    description: "低机位追踪、尘土飞扬、强节奏音乐卡点",
    meta: "5s / 1080P",
    tone: "from-[#f6f5f4] to-[#efe7dc]",
  },
  {
    title: "故事分镜",
    description: "从静态角色图延展成起承转合的短镜头",
    meta: "8s / 720P",
    tone: "from-[#ffffff] to-[#f0eee9]",
  },
  {
    title: "品牌广告",
    description: "产品、动物与场景共演，保留克制的高级感",
    meta: "6s / 1080P",
    tone: "from-[#f8f6f1] to-[#ffffff]",
  },
  {
    title: "社媒封面",
    description: "竖版构图、强主体、适合短视频首屏吸引",
    meta: "5s / 720P",
    tone: "from-[#f6f5f4] to-[#f2f9ff]",
  },
];

function getStatusLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING: "排队中",
    RUNNING: "生成中",
    SUCCEEDED: "已完成",
    FAILED: "失败",
    CANCELED: "已取消",
    UNKNOWN: "未知",
  };

  return labels[status] ?? status;
}

function UploadLabel({
  id,
  title,
  hint,
  previewUrl,
  compact = false,
}: {
  id: string;
  title: string;
  hint: string;
  previewUrl?: string;
  compact?: boolean;
}) {
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--whisper-border)] bg-white px-3 text-center text-sm font-semibold hover:border-[var(--focus-blue)] ${
        compact ? "h-16" : "h-36"
      }`}
    >
      {previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={previewUrl} alt="已上传素材预览" className="h-full w-full rounded-lg object-cover" />
      ) : (
        <>
          <span>{title}</span>
          <span className="mt-1 text-xs font-normal text-[var(--text-muted)]">{hint}</span>
        </>
      )}
    </label>
  );
}

export function HorseVideoApp() {
  const { status } = useSession();
  const signedIn = status === "authenticated";

  const [credits, setCredits] = useState<number>(0);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [buying, setBuying] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [pollingId, setPollingId] = useState<string | null>(null);

  const [prompt, setPrompt] = useState("一匹骏马在黄昏海边奔跑，电影感镜头");
  const [media, setMedia] = useState<VideoMedia[]>([]);
  const [resolution, setResolution] = useState<VideoResolution>("1080P");
  const [ratio, setRatio] = useState<VideoRatio>("16:9");
  const [duration, setDuration] = useState(5);
  const [watermark, setWatermark] = useState(true);
  const [audioSetting, setAudioSetting] = useState<VideoAudioSetting>("auto");
  const [message, setMessage] = useState("");
  const [activeMode, setActiveMode] = useState<VideoMode>("image");

  const currentJob = useMemo(
    () => (pollingId ? jobs.find((job) => job.id === pollingId) : null),
    [jobs, pollingId],
  );

  const selectedCost = useMemo(() => {
    const normalizedDuration = Math.max(3, Math.min(duration, 15));
    return normalizedDuration * (resolution === "1080P" ? 2 : 1);
  }, [duration, resolution]);

  const activeMedia = useMemo(() => {
    if (activeMode === "text") {
      return [];
    }

    if (activeMode === "image") {
      return media.filter((item) => item.type === "first_frame").slice(0, 1);
    }

    if (activeMode === "reference") {
      return media.filter((item) => item.type === "reference_image").slice(0, 9);
    }

    const sourceVideo = media.find((item) => item.type === "video");
    const referenceImages = media.filter((item) => item.type === "reference_image").slice(0, 5);
    return sourceVideo ? [sourceVideo, ...referenceImages] : referenceImages;
  }, [activeMode, media]);

  const canCreate =
    signedIn &&
    !!prompt.trim() &&
    (activeMode === "text" ||
      (activeMode === "image" && activeMedia.length === 1) ||
      (activeMode === "reference" && activeMedia.length >= 1) ||
      (activeMode === "edit" && activeMedia.some((item) => item.type === "video")));

  async function loadOverview() {
    setLoadingOverview(true);
    try {
      const res = await fetch("/api/me/overview");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "加载失败");
      }
      setCredits(data.credits ?? 0);
      setJobs(data.jobs ?? []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "加载失败");
    } finally {
      setLoadingOverview(false);
    }
  }

  async function buyCredits(packageId: string) {
    setBuying(packageId);
    try {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(data.error ?? "创建支付失败");
      }
      window.location.href = data.url;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "支付失败");
    } finally {
      setBuying(null);
    }
  }

  async function uploadMedia(file: File, type: VideoMedia["type"]) {
    setUploading(true);
    setMessage("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "上传失败");
      }
      const nextMedia = { type, url: data.url } satisfies VideoMedia;
      setMedia((current) => {
        if (type === "first_frame") {
          return [nextMedia, ...current.filter((item) => item.type !== "first_frame")];
        }

        if (type === "video") {
          return [nextMedia, ...current.filter((item) => item.type !== "video")];
        }

        const references = current.filter((item) => item.type === "reference_image");
        const limit = activeMode === "edit" ? 5 : 9;
        if (references.length >= limit) {
          return current;
        }
        return [...current, nextMedia];
      });
      setMessage(type === "video" ? "视频上传成功" : "图片上传成功");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "上传失败");
    } finally {
      setUploading(false);
    }
  }

  async function createJob() {
    setCreating(true);
    setMessage("");
    try {
      const res = await fetch("/api/video/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          mode: activeMode,
          media: activeMedia,
          resolution,
          ratio: activeMode === "text" || activeMode === "reference" ? ratio : undefined,
          duration,
          watermark,
          audioSetting: activeMode === "edit" ? audioSetting : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "创建任务失败");
      }
      const job = data.job as Job;
      setJobs((prev) => [job, ...prev.filter((item) => item.id !== job.id)]);
      setPollingId(job.id);
      setMessage("任务已创建，开始轮询状态");
      await pollJob(job.id);
      await loadOverview();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "创建任务失败");
    } finally {
      setCreating(false);
    }
  }

  async function pollJob(jobId: string) {
    const terminal = new Set(["SUCCEEDED", "FAILED", "CANCELED"]);
    for (let i = 0; i < 20; i += 1) {
      const res = await fetch(`/api/video/jobs/${jobId}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "查询任务失败");
      }
      const job = data.job as Job;
      setJobs((prev) => [job, ...prev.filter((item) => item.id !== job.id)]);
      if (terminal.has(job.status)) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 15000));
    }
    setMessage("任务仍在处理中，请稍后手动刷新");
  }

  function getVisibleVideoUrl(job: Job) {
    if (isVideoExpired(job.videoExpiresAt)) {
      return null;
    }

    return job.resultVideoUrl ?? job.temporaryVideoUrl;
  }

  function selectMode(mode: (typeof creationModes)[number]) {
    setActiveMode(mode.id);
    setPrompt(mode.prompt);
  }

  return (
    <div className="min-h-screen bg-white text-[rgba(0,0,0,0.95)]">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 lg:px-8">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-md border border-[var(--whisper-border)] bg-white text-[15px] font-bold shadow-[var(--card-shadow)]">
            H
          </div>
          <div>
            <div className="text-[15px] font-semibold">HorseVideo</div>
            <div className="hidden text-xs text-[var(--text-muted)] sm:block">AI horse video studio</div>
          </div>
        </div>
        <nav className="hidden items-center gap-6 text-[15px] font-semibold text-[var(--text-secondary)] md:flex">
          <a href="#studio" className="text-inherit hover:text-[rgba(0,0,0,0.95)]">
            工作台
          </a>
          <a href="#explore" className="text-inherit hover:text-[rgba(0,0,0,0.95)]">
            探索
          </a>
          <a href="#pricing" className="text-inherit hover:text-[rgba(0,0,0,0.95)]">
            点数
          </a>
          <a href="#jobs" className="text-inherit hover:text-[rgba(0,0,0,0.95)]">
            任务
          </a>
        </nav>
        <div className="flex items-center gap-3">
          {signedIn ? (
            <>
              <button
                onClick={loadOverview}
                className="rounded-[4px] border border-[var(--whisper-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-warm)]"
              >
                {loadingOverview ? "刷新中..." : "刷新余额"}
              </button>
              <button
                onClick={() => signOut()}
                className="rounded-[4px] border border-[var(--whisper-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-warm)]"
              >
                退出
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => signIn("google")}
                className="rounded-[4px] border border-[var(--whisper-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-warm)]"
              >
                Google 登录
              </button>
              <button
                onClick={() => signIn("email")}
                className="rounded-[4px] bg-[var(--brand-blue)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--brand-blue-active)]"
              >
                邮箱登录
              </button>
            </>
          )}
        </div>
      </header>

      <aside className="fixed left-5 top-28 z-10 hidden w-[76px] flex-col items-center gap-3 rounded-2xl border border-[var(--whisper-border)] bg-white/90 px-2 py-4 shadow-[var(--card-shadow)] backdrop-blur lg:flex">
        {sideNavItems.map((item) => (
          <a
            key={item}
            href={`#${item === "工作台" ? "studio" : item === "探索" ? "explore" : item === "套餐" ? "pricing" : "jobs"}`}
            className="flex h-14 w-full flex-col items-center justify-center rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-warm)] hover:text-[rgba(0,0,0,0.95)]"
          >
            <span className="mb-1 h-2 w-2 rounded-full bg-[var(--whisper-border)]" />
            {item}
          </a>
        ))}
      </aside>

      <main className="mx-auto max-w-7xl px-5 pb-20 lg:px-8">
        <section id="studio" className="relative overflow-hidden rounded-[28px] border border-[var(--whisper-border)] bg-[var(--surface-warm)] px-5 py-16 sm:px-8 lg:py-20">
          <div className="absolute inset-x-10 top-0 h-48 rounded-full bg-white/70 blur-3xl" />
          <div className="relative mx-auto max-w-4xl text-center">
            <span className="rounded-full bg-[#f2f9ff] px-3 py-1 text-xs font-semibold tracking-[0.125px] text-[var(--focus-blue)]">
              AI Video Studio
            </span>
            <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-bold leading-none tracking-[-1.2px] md:text-6xl md:tracking-[-2.125px]">
              用文字、图片或视频，生成有镜头感的马主题视频
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-lg font-medium leading-7 text-[var(--text-secondary)]">
              已适配 HappyHorse 图生、文生、参考生和视频编辑模型：先选类型，再补充素材与参数，最后一键生成。
            </p>
          </div>

          <div className="relative mx-auto mt-10 max-w-4xl rounded-2xl border border-[var(--whisper-border)] bg-white p-3 shadow-[var(--card-shadow)]">
            <div className="grid gap-2 rounded-xl bg-[var(--surface-warm)] p-2 md:grid-cols-4">
              {creationModes.map((mode) => (
                <button
                  key={mode.id}
                  onClick={() => selectMode(mode)}
                  className={`rounded-lg px-4 py-3 text-left transition ${
                    activeMode === mode.id
                      ? "border border-[var(--whisper-border)] bg-white shadow-[var(--card-shadow)]"
                      : "hover:bg-white/70"
                  }`}
                >
                  <span className="block text-sm font-bold">{mode.name}</span>
                  <span className="mt-1 block text-xs leading-5 text-[var(--text-secondary)]">{mode.description}</span>
                </button>
              ))}
            </div>

            <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_240px]">
              <div className="rounded-xl border border-[var(--whisper-border)] p-4">
                <label className="mb-2 block text-sm font-semibold">描述你想生成的镜头</label>
                <textarea
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  className="h-32 w-full resize-none rounded-[4px] border border-[#dddddd] bg-white p-3 text-sm leading-6 outline-none focus:border-[var(--focus-blue)]"
                  placeholder="例如：一匹黑马穿过晨雾森林，电影级光影，慢动作跟拍"
                />
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {toolChips.map((chip) => (
                    <button
                      key={chip}
                      onClick={() => setPrompt((current) => `${current}，${chip}`)}
                      className="rounded-full border border-[var(--whisper-border)] px-3 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-warm)]"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--whisper-border)] bg-[var(--surface-warm)] p-4">
                {activeMode === "text" ? (
                  <div className="flex h-36 flex-col justify-center rounded-xl border border-dashed border-[var(--whisper-border)] bg-white px-4 text-sm text-[var(--text-secondary)]">
                    文生视频无需上传素材。可在下方选择画面比例，适合快速生成不同平台尺寸。
                  </div>
                ) : null}

                {activeMode === "image" ? (
                  <>
                    <UploadLabel
                      id="first-frame"
                      title="上传首帧图片"
                      hint="PNG / JPG / WEBP，1 张"
                      previewUrl={activeMedia[0]?.url}
                    />
                    <input
                      id="first-frame"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) {
                          void uploadMedia(file, "first_frame");
                        }
                      }}
                      className="sr-only"
                    />
                  </>
                ) : null}

                {activeMode === "reference" ? (
                  <>
                    <UploadLabel id="reference-images" title="上传参考图" hint="PNG / JPG / WEBP，最多 9 张" />
                    <input
                      id="reference-images"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      onChange={(event) => {
                        Array.from(event.target.files ?? []).forEach((file) => void uploadMedia(file, "reference_image"));
                      }}
                      className="sr-only"
                    />
                  </>
                ) : null}

                {activeMode === "edit" ? (
                  <div className="grid gap-2">
                    <UploadLabel id="edit-video" title="上传待编辑视频" hint="MP4 / MOV，1 个，最大 100MB" />
                    <input
                      id="edit-video"
                      type="file"
                      accept="video/mp4,video/quicktime"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) {
                          void uploadMedia(file, "video");
                        }
                      }}
                      className="sr-only"
                    />
                    <UploadLabel id="edit-references" title="可选参考图" hint="最多 5 张" compact />
                    <input
                      id="edit-references"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      onChange={(event) => {
                        Array.from(event.target.files ?? []).forEach((file) => void uploadMedia(file, "reference_image"));
                      }}
                      className="sr-only"
                    />
                  </div>
                ) : null}

                {activeMedia.length > 0 ? (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {activeMedia.map((item) => (
                      <div key={`${item.type}-${item.url}`} className="rounded-lg border border-[var(--whisper-border)] bg-white p-2 text-xs text-[var(--text-muted)]">
                        {item.type === "video" ? "源视频" : item.type === "first_frame" ? "首帧" : "参考图"}
                      </div>
                    ))}
                  </div>
                ) : null}
                {uploading ? <p className="mt-2 text-xs text-[var(--text-secondary)]">上传中...</p> : null}
              </div>
            </div>

            <div className="mt-3 grid gap-3 rounded-xl border border-[var(--whisper-border)] p-3 md:grid-cols-[1fr_1fr_1fr_1fr_auto]">
              <label className="text-sm font-semibold">
                分辨率
                <select
                  value={resolution}
                  onChange={(event) => setResolution(event.target.value as VideoResolution)}
                  className="mt-1 w-full rounded-[4px] border border-[#dddddd] bg-white p-2 text-sm"
                >
                  <option value="720P">720P</option>
                  <option value="1080P">1080P</option>
                </select>
              </label>
              <label className="text-sm font-semibold">
                时长
                <input
                  type="number"
                  min={3}
                  max={15}
                  value={duration}
                  onChange={(event) => setDuration(Number(event.target.value))}
                  className="mt-1 w-full rounded-[4px] border border-[#dddddd] bg-white p-2 text-sm"
                />
              </label>
              {activeMode === "text" || activeMode === "reference" ? (
                <label className="text-sm font-semibold">
                  画面比例
                  <select
                    value={ratio}
                    onChange={(event) => setRatio(event.target.value as VideoRatio)}
                    className="mt-1 w-full rounded-[4px] border border-[#dddddd] bg-white p-2 text-sm"
                  >
                    {VIDEO_RATIOS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {activeMode === "edit" ? (
                <label className="text-sm font-semibold">
                  声音
                  <select
                    value={audioSetting}
                    onChange={(event) => setAudioSetting(event.target.value as VideoAudioSetting)}
                    className="mt-1 w-full rounded-[4px] border border-[#dddddd] bg-white p-2 text-sm"
                  >
                    <option value="auto">模型自动控制</option>
                    <option value="origin">保留原声</option>
                  </select>
                </label>
              ) : null}
              <label className="flex items-center gap-2 self-end rounded-[4px] border border-[var(--whisper-border)] bg-white px-3 py-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={watermark}
                  onChange={(event) => setWatermark(event.target.checked)}
                />
                添加水印
              </label>
              <div className="flex flex-col justify-end">
                <span className="mb-1 text-xs text-[var(--text-muted)]">预计消耗 {selectedCost} 点</span>
                <button
                  disabled={creating || !canCreate}
                  onClick={() => void createJob()}
                  className="rounded-[4px] bg-[var(--brand-blue)] px-5 py-2 text-sm font-semibold text-white hover:bg-[var(--brand-blue-active)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {creating ? "提交中..." : signedIn ? "生成视频" : "登录后生成"}
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-2 text-sm text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between">
              <p>
                当前点数: <span className="font-semibold text-[rgba(0,0,0,0.95)]">{credits}</span>
                {!signedIn ? " · 请先登录后开始创建" : null}
              </p>
              {message ? <p>{message}</p> : null}
            </div>
          </div>
        </section>

        <section id="explore" className="py-16">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <span className="rounded-full bg-[#f2f9ff] px-3 py-1 text-xs font-semibold tracking-[0.125px] text-[var(--focus-blue)]">
                Explore
              </span>
              <h2 className="mt-4 text-3xl font-bold tracking-[-1px] md:text-5xl md:tracking-[-1.5px]">探索可复用的生成方向</h2>
            </div>
            <p className="max-w-md text-sm leading-6 text-[var(--text-secondary)]">
              借鉴参考产品的“发现”区块，但使用暖白卡片、轻边框和克制阴影，保持当前设计体系。
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {showcaseItems.map((item) => (
              <article
                key={item.title}
                className="group overflow-hidden rounded-2xl border border-[var(--whisper-border)] bg-white shadow-[var(--card-shadow)]"
              >
                <div className={`h-40 bg-gradient-to-br ${item.tone} p-4`}>
                  <div className="flex h-full flex-col justify-between rounded-xl border border-white/80 bg-white/45 p-4">
                    <span className="w-fit rounded-full bg-white px-2 py-1 text-xs font-semibold text-[var(--text-secondary)]">
                      {item.meta}
                    </span>
                    <div className="h-12 w-20 rounded-full border border-[var(--whisper-border)] bg-white/80 transition group-hover:translate-x-2" />
                  </div>
                </div>
                <div className="p-5">
                  <h3 className="text-xl font-bold tracking-[-0.25px]">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">{item.description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section id="pricing" className="rounded-[24px] bg-[var(--surface-warm)] px-5 py-12 sm:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <h2 className="text-3xl font-bold tracking-[-1px] md:text-5xl md:tracking-[-1.5px]">按需购买点数</h2>
              <p className="mt-3 text-[var(--text-secondary)]">1080P 会消耗双倍点数，生成前会显示预计消耗。</p>
            </div>
            {signedIn ? (
              <button
                onClick={loadOverview}
                className="w-fit rounded-[4px] border border-[var(--whisper-border)] bg-white px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-warm)]"
              >
                {loadingOverview ? "刷新中..." : "刷新余额"}
              </button>
            ) : null}
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {packages.map((pkg) => (
              <article key={pkg.id} className="rounded-2xl border border-[var(--whisper-border)] bg-white p-6 shadow-[var(--card-shadow)]">
                <h3 className="text-xl font-bold tracking-[-0.25px]">{pkg.name}</h3>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">{pkg.credits} 点数</p>
                <p className="mt-5 text-4xl font-bold tracking-[-1px]">{pkg.price}</p>
                <button
                  disabled={!signedIn || buying === pkg.id}
                  onClick={() => buyCredits(pkg.id)}
                  className="mt-5 w-full rounded-[4px] bg-[var(--brand-blue)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--brand-blue-active)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {buying === pkg.id ? "跳转支付..." : signedIn ? "购买点数" : "登录后购买"}
                </button>
              </article>
            ))}
          </div>
        </section>

        <section id="jobs" className="py-16">
          <div className="mb-6 flex flex-col justify-between gap-3 md:flex-row md:items-end">
            <div>
              <h2 className="text-3xl font-bold tracking-[-1px] md:text-5xl md:tracking-[-1.5px]">最近任务</h2>
              <p className="mt-3 text-sm text-[var(--text-secondary)]">
                视频最多保存 {MAX_SAVED_VIDEOS_PER_USER} 个，生成成功后保留 {VIDEO_RETENTION_HOURS} 小时。
              </p>
            </div>
            {currentJob && !["SUCCEEDED", "FAILED", "CANCELED"].includes(currentJob.status) ? (
              <button
                onClick={() => void pollJob(currentJob.id)}
                className="w-fit rounded-[4px] border border-[var(--whisper-border)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-warm)]"
              >
                继续轮询当前任务
              </button>
            ) : null}
          </div>

          {jobs.length === 0 ? (
            <div className="rounded-2xl border border-[var(--whisper-border)] bg-white p-8 text-center text-sm text-[var(--text-secondary)] shadow-[var(--card-shadow)]">
              暂无任务。生成完成的视频会出现在这里。
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {jobs.map((job) => {
                const videoUrl = getVisibleVideoUrl(job);

                return (
                  <article key={job.id} className="rounded-2xl border border-[var(--whisper-border)] bg-white p-5 shadow-[var(--card-shadow)]">
                    <div className="flex items-center justify-between gap-4">
                      <span className="rounded-full bg-[#f2f9ff] px-2 py-1 text-xs font-semibold text-[var(--focus-blue)]">
                        {getStatusLabel(job.status)}
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">{new Date(job.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-[var(--text-secondary)] line-clamp-2">{job.prompt}</p>
                    {job.videoExpiresAt ? (
                      <p className="mt-2 text-xs text-[var(--text-muted)]">
                        有效至 {new Date(job.videoExpiresAt).toLocaleString()}
                      </p>
                    ) : null}
                    {job.providerErrorMessage ? (
                      <p className="mt-2 text-xs text-[#dd5b00]">{job.providerErrorMessage}</p>
                    ) : null}
                    {videoUrl ? (
                      <video
                        className="mt-4 w-full rounded-xl border border-[var(--whisper-border)]"
                        controls
                        src={videoUrl}
                      />
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
