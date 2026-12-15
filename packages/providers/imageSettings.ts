type ImageCapabilities = { imageRatios?: readonly string[]; imageSizes?: readonly string[]; rules?: readonly unknown[] };
const ratios = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"];
const sizes = ["1K", "2K", "4K"];
export const imageQualityChoices = [{ value: "low", label: "Thấp" }, { value: "medium", label: "Trung bình" }, { value: "high", label: "Cao" }];

export function imageSizeRatio(size?: string) {
  const dimensions = size?.trim().match(/^([1-9]\d{0,7})\s*[x×]\s*([1-9]\d{0,7})$/i);
  if (!dimensions) return;
  const width = Number(dimensions[1]);
  const height = Number(dimensions[2]);
  let divisor = width;
  let remainder = height;
  while (remainder) [divisor, remainder] = [remainder, divisor % remainder];
  return `${width / divisor}:${height / divisor}`;
}

export function imageSizeMatchesRatio(size?: string, ratio?: string) {
  const fixedRatio = imageSizeRatio(size);
  if (!fixedRatio || !ratio) return true;
  const [width, height] = fixedRatio.split(":").map(Number);
  const [ratioWidth, ratioHeight] = ratio.split(":").map(Number);
  return width! * ratioHeight! === height! * ratioWidth!;
}
export function imageSettingRule(model: ImageCapabilities | undefined, field: string): Record<string, unknown> | undefined {
  function find(rules: readonly unknown[] | undefined): Record<string, unknown> | undefined {
    for (const item of rules ?? []) {
      if (!item || typeof item !== "object") continue;
      const rule = item as Record<string, unknown>;
      if (rule.field === field) return rule;
      const nested = find(Array.isArray(rule.children) ? rule.children : undefined);
      if (nested) return nested;
      for (const control of Array.isArray(rule.control) ? rule.control : []) { const found = find(Array.isArray(control?.rule) ? control.rule : undefined); if (found) return found; }
    }
  }
  return find(model?.rules);
}
function ruleValues(model: ImageCapabilities | undefined, field: string): string[] {
  const options = imageSettingRule(model, field)?.options;
  return Array.isArray(options) ? options.flatMap(item => typeof item?.value === "string" ? [item.value] : []) : [];
}
export function imageSettingViaApi(model: ImageCapabilities | undefined, field: "ratio" | "size" | "quality", value: string) {
  if (!value) return true;
  if (field === "quality") { const rule = imageSettingRule(model, field); const options = ruleValues(model, field); return !!rule && (options.length ? options.includes(value) : typeof rule.value !== "number" && typeof rule.value !== "boolean"); }
  return (field === "ratio" ? model?.imageRatios : model?.imageSizes)?.includes(value) || ruleValues(model, field).includes(value) || false;
}
export function imageRatioOptions(model?: ImageCapabilities, selected = "") { return [...new Set([...(model?.imageRatios ?? []), ...ruleValues(model, "ratio"), ...ratios, selected].filter(value => /^[1-9]\d{0,3}:[1-9]\d{0,3}$/.test(value)))]; }
export function imageSizeOptions(model?: ImageCapabilities, selected = "") { return [...new Set([...(model?.imageSizes ?? []), ...ruleValues(model, "size"), ...sizes, selected].filter(value => value && value.length <= 64 && !/[\u0000-\u001f\u007f]/.test(value)))]; }
export function imagePromptSettings(model: ImageCapabilities | undefined, request: { ratio?: string; size?: string; other?: Record<string, unknown> }) {
  return ([["ratio", request.ratio], ["size", request.size], ["quality", request.other?.quality]] as const).flatMap(([field, value]) => typeof value === "string" && value && !imageSettingViaApi(model, field, value) ? [{ field, value }] : []);
}
/** Resolve once before submission; never retry a provider request to change transport. */
export function resolveImageSettings<T extends { prompt: string; ratio?: string; size?: string; other?: Record<string, unknown> }>(model: ImageCapabilities | undefined, request: T) {
  if (typeof request.other?.quality === "string" && (request.other.quality.length > 64 || /[\u0000-\u001f\u007f]/.test(request.other.quality))) throw new Error("Giá trị chất lượng ảnh không hợp lệ; tối đa 64 ký tự trên một dòng.");
  const other = { ...request.other };
  const size = imageSizeMatchesRatio(request.size, request.ratio) ? request.size : undefined;
  if (!size && typeof other.size === "string" && !imageSizeMatchesRatio(other.size, request.ratio)) delete other.size;
  const fallback = imagePromptSettings(model, { ...request, size });
  for (const { field } of fallback) delete other[field];
  if (request.ratio && imageSettingRule(model, "ratio") && imageSettingViaApi(model, "ratio", request.ratio)) other.ratio = request.ratio;
  if (size && imageSettingRule(model, "size") && imageSettingViaApi(model, "size", size)) other.size = size;
  const labels = { ratio: "Tỷ lệ khung hình", size: "Độ phân giải mong muốn", quality: "Chất lượng hình ảnh" };
  const instructions = fallback.map(({ field, value }) => `${labels[field]}: ${value}${field === "quality" ? ` (${imageQualityChoices.find(item => item.value === value)?.label || value})` : ""}.`);
  const prompt = instructions.length ? `${request.prompt}\n\nTHÔNG SỐ ĐẦU RA NGƯỜI DÙNG ĐÃ CHỌN\n${instructions.join("\n")}\nÁp dụng các yêu cầu này cho ảnh mới; không đổi sang thông số mặc định hoặc thông số của ảnh tham chiếu.` : request.prompt;
  if (prompt.length > 100000) throw new Error("Prompt và thông số bổ sung vượt quá 100.000 ký tự. Hãy rút gọn nội dung trước khi tạo.");
  return { ...request,
    prompt,
    ratio: fallback.some(item => item.field === "ratio") ? undefined : request.ratio,
    size: fallback.some(item => item.field === "size") ? undefined : size,
    quality: typeof other.quality === "string" && imageSettingViaApi(model, "quality", other.quality) ? other.quality : undefined,
    other,
  };
}
