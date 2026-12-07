import type { NodeMediaModel, NodeVideoRequest } from "@toonflow/nodes-scaffold/nodeAi";

export const retakeDirectory = "assets/videoRetake";
export const minimumRetakeLength = 0.25;
export const maximumRetakeLength = 30;

export type VideoRetakeInput = "frames" | "framesAndClip" | "clip" | "firstImage";
type VideoMode = NonNullable<NodeVideoRequest["mode"]>;
type ReferenceMode = Extract<VideoMode, string[]>;

function isReferenceMode(mode: string | string[]): mode is ReferenceMode {
  return Array.isArray(mode) && mode.length > 0 && mode.length <= 3
    && mode.every(field => /^(?:image|video|audio)Reference:(?:[1-9]\d?|1\d{2}|2[0-4]\d|25[0-6])$/.test(field));
}

export function videoRetakeModes(model: NodeMediaModel, extraImages = 0) {
  const modes = model.mode ?? [];
  const referenceModes = modes.filter(isReferenceMode);
  const imageLimit = (mode: ReferenceMode) => Math.min(64, Number(mode.find(field => field.startsWith("imageReference:"))?.split(":")[1] ?? 0));
  const videoModes = referenceModes.filter(mode => mode.some(field => field.startsWith("videoReference:")));
  const frameMode = extraImages ? undefined : modes.find(mode => mode === "startEndRequired" || mode === "endFrameOptional" || mode === "startFrameOptional");
  const frames = frameMode ?? referenceModes.find(mode => imageLimit(mode) >= 2 + extraImages);
  const firstImage = !extraImages && modes.includes("singleImage") ? "singleImage" as const : referenceModes.find(mode => imageLimit(mode) >= 1 + extraImages);
  return {
    frames, firstImage,
    framesAndClip: videoModes.find(mode => imageLimit(mode) >= 2 + extraImages),
    clip: videoModes.find(mode => imageLimit(mode) >= extraImages),
  };
}

export function videoRetakePlan(model: NodeMediaModel, length: number, aspect: number, input: VideoRetakeInput, extraImages = 0) {
  const mode = videoRetakeModes(model, extraImages)[input];
  if (!mode) return;
  const rows = model.durationResolutionMap ?? [];
  const durations = rows.flatMap(row => row.duration).filter(value => Number.isFinite(value) && value > 0);
  const duration = durations.sort((a, b) => Math.abs(a - length) - Math.abs(b - length) || a - b)[0];
  const candidates = rows.filter(row => duration === undefined || row.duration.includes(duration));
  const ratios = [...new Set(candidates.flatMap(row => row.ratio ?? []))];
  const distance = (ratio: string) => {
    const [width, height] = ratio.split(":").map(Number);
    return width && height && aspect > 0 ? Math.abs(Math.log(width / height / aspect)) : Infinity;
  };
  const ratio = aspect > 0 ? ratios.filter(value => Number.isFinite(distance(value)))
    .sort((a, b) => distance(a) - distance(b))[0] : undefined;
  const resolution = candidates.find(row => !ratio || !row.ratio?.length || row.ratio.includes(ratio))?.resolution[0];
  return { mode, duration, ratio, resolution };
}

export function videoRetakeReferenceOrder(input: VideoRetakeInput, mode: VideoMode, extraImages = 0): NonNullable<NodeVideoRequest["referenceOrder"]> {
  if (input === "frames" && !Array.isArray(mode)) return [{ type: "firstFrame" }, { type: "lastFrame" }];
  const first = { type: "image" as const, index: 0 };
  const last = { type: "image" as const, index: 1 };
  const video = { type: "video" as const, index: 0 };
  const boundaries = input === "framesAndClip" ? [first, last, video] : input === "frames" ? [first, last] : input === "firstImage" ? [first] : [video];
  const boundaryImages = boundaries.filter(item => item.type === "image").length;
  return [...boundaries, ...Array.from({ length: extraImages }, (_, index) => ({ type: "image" as const, index: boundaryImages + index }))];
}

export function videoRetakeReferences(input: VideoRetakeInput, mode: VideoMode, clip: string, first: string, last: string,
  extraImages: NonNullable<NodeVideoRequest["images"]> = []) {
  const frames = [{ path: first, mimeType: "image/jpeg" }, { path: last, mimeType: "image/jpeg" }];
  const videos = [{ path: clip, mimeType: "video/mp4" }];
  const referenceOrder = videoRetakeReferenceOrder(input, mode, extraImages.length);
  if (input === "frames" && !Array.isArray(mode)) return { firstFrame: frames[0], lastFrame: frames[1], referenceOrder };
  const images = [...(input === "clip" ? [] : input === "firstImage" ? frames.slice(0, 1) : frames), ...extraImages];
  return { ...(images.length && { images }), ...((input === "clip" || input === "framesAndClip") && { videos }), referenceOrder };
}

export function retakeOutputInstructions(length: number, width: number, height: number) {
  const seconds = length.toFixed(2);
  let size = "";
  if (width > 0 && height > 0) {
    let divisor = width, remainder = height;
    while (remainder) [divisor, remainder] = [remainder, divisor % remainder];
    size = ` Giữ tỷ lệ ${width / divisor}:${height / divisor} và bố cục của video nguồn (${width} × ${height} px).`;
  }
  return `Tạo đoạn thay thế dài đúng ${seconds} giây, từ 0 đến ${seconds} giây.${size} Giữ chuyển động liền mạch ở hai điểm nối.`;
}

export type VideoRetakeJob = {
  id: string;
  source: { url: string; mimeType: string; name?: string };
  start: number;
  end: number;
  keepOriginalAudio: boolean;
  request: NodeVideoRequest;
  canvasId?: string | null;
};

export function retakeFileError(cause: unknown, code: string) {
  return (cause as { response?: { data?: { data?: { code?: string } } } } | null)?.response?.data?.data?.code === code;
}
