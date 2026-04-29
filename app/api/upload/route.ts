import { NextResponse } from "next/server";

import { uploadBufferToR2 } from "@/lib/r2";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_VIDEO_TYPES = new Set(["video/mp4", "video/quicktime"]);

export async function POST(request: Request) {
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "请上传文件" }, { status: 400 });
  }

  const isImage = ALLOWED_IMAGE_TYPES.has(file.type);
  const isVideo = ALLOWED_VIDEO_TYPES.has(file.type);
  if (!isImage && !isVideo) {
    return NextResponse.json({ error: "仅支持 JPG/PNG/WEBP 图片或 MP4/MOV 视频" }, { status: 400 });
  }

  if (isImage && file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: "图片不能超过 10MB" }, { status: 400 });
  }

  if (isVideo && file.size > 100 * 1024 * 1024) {
    return NextResponse.json({ error: "视频不能超过 100MB" }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  const key = `uploads/${Date.now()}-${crypto.randomUUID()}-${file.name}`;
  const url = await uploadBufferToR2(key, Buffer.from(arrayBuffer), file.type);

  return NextResponse.json({ url, mediaKind: isVideo ? "video" : "image" });
}
