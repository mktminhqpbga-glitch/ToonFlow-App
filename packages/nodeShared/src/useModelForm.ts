import { computed, watch, type Ref } from "vue";
import formCreate, { type Rule } from "@form-create/element-ui";
import { findNodeModel, type NodeMediaModel } from "@toonflow/nodes-scaffold/runtime";
import { imageRatioOptions, imageSizeMatchesRatio, imageSizeOptions } from "@toonflow/providers";

export function useModelForm(data: Ref<{ model: string; other: Record<string, unknown> }>, model: Ref<NodeMediaModel | undefined>, preserve: string[] = []) {
  let previousModel = data.value.model;

  watch([() => data.value.model, model], ([modelKey, selectedModel]) => {
    const sameModel = selectedModel && findNodeModel([selectedModel], previousModel);
    const values = modelKey === previousModel || sameModel ? data.value.other : {};
    previousModel = modelKey;
    if (!selectedModel) {
      if (values !== data.value.other) data.value.other = values;
      return;
    }
    const retained = Object.fromEntries(preserve.filter(field => Object.hasOwn(data.value.other, field)).map(field => [field, data.value.other[field]]));
    data.value.other = { ...getModelFormValues(selectedModel, values), ...retained };
  }, { immediate: true, flush: "sync" });
}

export function getModelFormValues(model: NodeMediaModel, values: Record<string, unknown>, updates: Record<string, unknown> = {}) {
  const fields = new Map<string, unknown>();
  collectFields(formCreate.copyRules(model.rules ?? []), fields);
  for (const field of Object.keys(updates)) {
    if (!fields.has(field)) throw new Error(`当前模型不支持自定义配置 ${field}，请查看 getConfig 返回的模型 rules`);
  }
  const nextValues = { ...values, ...updates };
  return Object.fromEntries([...fields].map(([field, value]) => [field, Object.hasOwn(nextValues, field) ? nextValues[field] : value]));
}

export function useImageModelForm(data: Ref<{ model: string; other: Record<string, unknown>; size: string; ratio: string }>, model: Ref<NodeMediaModel | undefined>, useDefaults = true) {
  useModelForm(data, model, ["quality"]);
  const sizeOptions = computed(() => imageSizeOptions(model.value, data.value.size));
  const ratioOptions = computed(() => imageRatioOptions(model.value, data.value.ratio));
  const selectedSize = computed(() => imageSizeMatchesRatio(data.value.size, data.value.ratio) ? data.value.size : "");
  if (useDefaults) watch(model, choice => {
    if (!choice) return;
    // Giữ lựa chọn đã lưu; giá trị chưa được mô hình khai báo sẽ gửi qua prompt.
    if (!data.value.size) data.value.size = choice.imageSizes?.[0] || "2K";
    if (!data.value.ratio) data.value.ratio = choice.imageRatios?.[0] || "16:9";
  }, { flush: "sync" });
  return { sizeOptions, ratioOptions, selectedSize };
}

function collectFields(rules: unknown, fields: Map<string, unknown>) {
  if (!Array.isArray(rules)) return;
  for (const rule of rules) {
    if (!rule || typeof rule !== "object") continue;
    const item = rule as Rule;
    if (typeof item.field === "string") fields.set(item.field, item.value);
    collectFields(item.children, fields);
    if (Array.isArray(item.control)) {
      for (const control of item.control) collectFields(control?.rule, fields);
    }
  }
}
