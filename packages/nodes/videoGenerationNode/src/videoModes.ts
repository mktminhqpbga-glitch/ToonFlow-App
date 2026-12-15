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

/** Tự chọn chế độ dựa trên tham chiếu thực tế, không giữ chế độ cũ do người dùng từng chọn. */
export function chooseVideoMode(modes: readonly VideoMode[], counts: ReferenceCounts): VideoMode | undefined {
  const matching = modes.filter(mode => matchesVideoMode(mode, counts));
  if (!matching.length) return;
  if (counts.image + counts.video + counts.audio === 0) return matching.find(mode => mode === "text");
  // Một ảnh được gửi như ảnh tham chiếu, không tự ép thành khung đầu/cuối.
  if (counts.image === 1 && !counts.video && !counts.audio) {
    return matching.find(mode => mode === "singleImage")
      ?? matching.find(Array.isArray)
      ?? matching.find(mode => mode === "endFrameOptional")
      ?? matching.find(mode => mode === "startFrameOptional");
  }
  return matching.find(Array.isArray)
    ?? matching.find(mode => mode === "startEndRequired")
    ?? matching.find(mode => mode === "endFrameOptional")
    ?? matching.find(mode => mode === "startFrameOptional");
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
