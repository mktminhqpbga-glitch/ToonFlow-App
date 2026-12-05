<template>
  <div class="imageOutputOptions">
    <div class="sectionLabel">Độ phân giải<el-button v-if="allowDefault && size" text size="small" :disabled="disabled" @click="size = ''">Theo mô hình</el-button></div>
    <div class="optionGrid" role="group" aria-label="Độ phân giải ảnh"><el-button v-for="item in sizes" :key="item" :disabled="disabled" :type="size === item ? 'primary' : 'default'" :plain="size === item" :aria-pressed="size === item" :title="transport('size', item)" @click="size = item"><span>{{ item }}<small>{{ transport('size', item) }}</small></span></el-button></div>
    <div class="sectionLabel">Tỷ lệ khung hình<el-button v-if="allowDefault && ratio" text size="small" :disabled="disabled" @click="ratio = ''">Theo mô hình</el-button></div>
    <div class="optionGrid ratioOptions" role="group" aria-label="Tỷ lệ khung hình ảnh"><el-button v-for="item in ratios" :key="item" :disabled="disabled" :type="ratio === item ? 'primary' : 'default'" :plain="ratio === item" :aria-pressed="ratio === item" :title="transport('ratio', item)" @click="ratio = item"><span><span class="ratioShape" :style="ratioStyle(item)" aria-hidden="true" />{{ item }}<small>{{ transport('ratio', item) }}</small></span></el-button></div>
    <template v-if="!imageSettingRule(model, 'quality')"><div class="sectionLabel">Chất lượng</div><el-select v-model="quality" :disabled="disabled" aria-label="Chất lượng ảnh"><el-option label="Mặc định của mô hình" value="" /><el-option v-for="item in imageQualityChoices" :key="item.value" :value="item.value" :label="`${item.label} · ${transport('quality', item.value)}`" /></el-select></template>
    <p v-if="fallback.length" class="fallbackHint">Gửi qua prompt: {{ fallback.map(item => `${fieldLabels[item.field]} ${item.value}`).join(' · ') }}. Mô-đun chưa khai báo hỗ trợ các lựa chọn này qua API; kết quả phụ thuộc mô hình, không bảo đảm đúng số pixel.</p>
    <modelForm v-model="formOther" :rules="model?.rules" :disabled="disabled" />
  </div>
</template>
<script setup lang="ts">
import { computed } from "vue";
import { ElButton, ElOption, ElSelect } from "element-plus";
import { imagePromptSettings, imageQualityChoices, imageSettingRule, imageSettingViaApi } from "@toonflow/providers";
import type { NodeMediaModel } from "@toonflow/nodes-scaffold/nodeAi";
import modelForm from "./modelForm.vue";
const props = defineProps<{ sizes: string[]; ratios: string[]; model?: NodeMediaModel; disabled?: boolean; allowDefault?: boolean }>();
const size = defineModel<string>("size", { required: true });
const ratio = defineModel<string>("ratio", { required: true });
const other = defineModel<Record<string, unknown>>("other", { required: true });
const formOther = computed({ get: () => { if (imageSettingRule(props.model, "quality")) return other.value; const { quality: _quality, ...values } = other.value; return values; }, set: values => { other.value = { ...values, ...(!imageSettingRule(props.model, "quality") && other.value.quality !== undefined ? { quality: other.value.quality } : {}) }; } });
const quality = computed({ get: () => typeof other.value.quality === "string" ? other.value.quality : "", set: value => { const next = { ...other.value }; if (value) next.quality = value; else delete next.quality; other.value = next; } });
const fallback = computed(() => imagePromptSettings(props.model, { ratio: ratio.value, size: size.value, other: other.value }));
const fieldLabels = { ratio: "tỷ lệ", size: "độ phân giải", quality: "chất lượng" };
function transport(field: "ratio" | "size" | "quality", value: string) { return imageSettingViaApi(props.model, field, value) ? "Qua API" : "Qua prompt"; }
function ratioStyle(value: string) { const [width = 1, height = 1] = value.split(":").map(Number); return { width: `${18 * Math.min(width / height, 1)}px`, height: `${18 * Math.min(height / width, 1)}px` }; }
</script>
<style scoped lang="scss">
.imageOutputOptions { min-width: 0; .sectionLabel { margin: 14px 0 8px; font-size: 12px; font-weight: 600; &:first-child { margin-top: 0; } } .optionGrid { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 6px; .el-button { margin: 0; height: auto; min-height: 42px; padding: 8px 5px; :deep(> span) { width: 100%; } span { display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; } small { font-size: 9px; font-weight: 400; opacity: .75; } } } .ratioOptions .el-button { min-height: 68px; } .ratioShape { display: inline-block; border: 1px solid currentColor; border-radius: 2px; } .el-select { width: 100%; } .fallbackHint { font-size: 11px; line-height: 1.65; color: var(--el-text-color-secondary); margin: 12px 0 0; } }
</style>
