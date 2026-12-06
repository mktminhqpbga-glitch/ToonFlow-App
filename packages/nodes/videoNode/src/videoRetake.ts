import type { NodeMediaModel, NodeVideoRequest } from "@toonflow/nodes-scaffold/nodeAi";

export const retakeDirectory = "assets/videoRetake";
export const minimumRetakeLength = 0.25;
export const maximumRetakeLength = 30;

export type VideoRetakeInput = "frames" | "framesAndClip" | "clip";
type ReferenceMode = Extract<NonNullable<NodeVideoRequest["mode"]>, string[]>;

function isReferenceMode(mode: string | string[]): mode is ReferenceMode {
  return Array.isArray(mode) && mode.length > 0 && mode.length <= 3
    && mode.every(field => /^(?:image|video|audio)Reference:(?:[1-9]\d?|1\d{2}|2[0-4]\d|25[0-6])$/.test(field));
}

export function videoRetakeModes(model: NodeMediaModel) {
  const modes = model.mode ?? [];
  const frames = modes.find(mode => mode === "startEndRequired" || mode === "endFrameOptional" || mode === "startFrameOptional");
  const referenceModes = modes.filter(isReferenceMode);
  const clip = referenceModes.find(mode => mode.some(field => field.startsWith("videoReference:")));
  const framesAndClip = referenceModes.find(mode => mode.some(field => field.startsWith("videoReference:"))
    && mode.some(field => field.startsWith("imageReference:") && Number(field.split(":")[1]) >= 2));
  return { frames, framesAndClip, clip };
}

export function retakeTimingNeedsConfirmation(expected: number, actual: number) {
  return Math.abs(expected - actual) > Math.min(1, expected * 0.2);
}

export function videoRetakePlan(model: NodeMediaModel, length: number, aspect: number, input: VideoRetakeInput) {
  const mode = videoRetakeModes(model)[input];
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

export function videoRetakeReferenceOrder(input: VideoRetakeInput): NonNullable<NodeVideoRequest["referenceOrder"]> {
  if (input === "frames") return [{ type: "firstFrame" }, { type: "lastFrame" }];
  const video = { type: "video" as const, index: 0 };
  return input === "framesAndClip" ? [{ type: "image", index: 0 }, { type: "image", index: 1 }, video] : [video];
}

export function videoRetakeReferences(input: VideoRetakeInput, clip: string, first: string, last: string) {
  const frames = [{ path: first, mimeType: "image/jpeg" }, { path: last, mimeType: "image/jpeg" }];
  const videos = [{ path: clip, mimeType: "video/mp4" }];
  const referenceOrder = videoRetakeReferenceOrder(input);
  if (input === "frames") return { firstFrame: frames[0], lastFrame: frames[1], referenceOrder };
  return input === "framesAndClip" ? { videos, images: frames, referenceOrder } : { videos, referenceOrder };
}

export type VideoRetakeJob = {
  id: string;
  source: { url: string; mimeType: string; name?: string };
  start: number;
  end: number;
  keepOriginalAudio: boolean;
  request: NodeVideoRequest;
};

export function retakeFileError(cause: unknown, code: string) {
  return (cause as { response?: { data?: { data?: { code?: string } } } } | null)?.response?.data?.data?.code === code;
}
