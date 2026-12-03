import { t } from "@toonflow/i18n/vue";
import type { NodeMediaModel } from "@toonflow/nodes-scaffold/runtime";

type VideoMode = NonNullable<NodeMediaModel["mode"]>[number];
type ReferenceCounts = { image: number; video: number; audio: number };

export function matchesVideoMode(mode: VideoMode, counts: ReferenceCounts) {
  const { image, video, audio } = counts;
  if (Array.isArray(mode)) return image + video + audio > 0 && Object.entries(counts).every(([type, count]) =>
    count <= Number(mode.find(item => item.startsWith(`${type}Reference:`))?.split(":")[1] ?? 0)
  );
  if (mode === "text") return image + video + audio === 0;
  if (video || audio) return false;
  if (mode === "singleImage") return image === 1;
  if (mode === "startEndRequired") return image === 2;
  return ["endFrameOptional", "startFrameOptional"].includes(mode) && image >= 1 && image <= 2;
}

export function videoModeLabel(mode: VideoMode) {
  if (Array.isArray(mode)) {
    const limit = (type: string) => Number(mode.find(item => item.startsWith(`${type}Reference:`))?.split(":")[1] ?? 0);
    return t`混合参考（最多 ${limit("image")} 张图片、${limit("video")} 个视频、${limit("audio")} 个音频）`;
  }
  if (mode === "text") return t`文生视频（不接收图片、视频或音频）`;
  if (mode === "singleImage") return t`单图参考（恰好 1 张图片）`;
  if (mode === "startEndRequired") return t`首尾帧（恰好 2 张图片）`;
  if (mode === "endFrameOptional") return t`首帧必填、尾帧可选（1–2 张图片）`;
  if (mode === "startFrameOptional") return t`尾帧必填、首帧可选（1–2 张图片）`;
  return mode;
}
