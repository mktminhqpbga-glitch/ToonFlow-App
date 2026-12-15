<template>
  <div class="imageOutputOptions">
    <div class="sectionLabel">Tỷ lệ khung hình<el-button v-if="allowDefault && ratio" text size="small" :disabled="disabled" @click="selectRatio('')">Theo mô hình</el-button></div>
    <div class="optionGrid" role="group" aria-label="Tỷ lệ khung hình ảnh">
      <el-button v-for="item in ratios" :key="item" :disabled="disabled" :type="ratio === item ? 'primary' : 'default'"
        :plain="ratio === item" :aria-pressed="ratio === item" :title="transport('ratio', item)" @click="selectRatio(item)">
        <span class="optionLabel"><span class="ratioShape" :style="ratioStyle(item)" aria-hidden="true" />{{ item }}</span>
        <small v-if="!imageSettingViaApi(model, 'ratio', item)">Qua prompt</small>
      </el-button>
    </div>
    <div class="sectionLabel">Độ phân giải<el-button v-if="allowDefault && selectedSize" text size="small" :disabled="disabled" @click="selectSize('')">Theo mô hình</el-button></div>
    <div class="optionGrid" role="group" aria-label="Độ phân giải ảnh">
      <el-button v-for="item in sizes" :key="item" :disabled="disabled" :type="selectedSize === item ? 'primary' : 'default'"
        :plain="selectedSize === item" :aria-pressed="selectedSize === item" :title="transport('size', item)" @click="selectSize(item)">
        <span class="optionLabel">{{ item }}</span><small v-if="!imageSettingViaApi(model, 'size', item)">Qua prompt</small>
      </el-button>
    </div>
    <p v-if="!selectedSize" class="fieldHint">Độ phân giải theo mô hình.</p>
    <template v-if="!imageSettingRule(model, 'quality')">
      <div class="sectionLabel">Chất lượng</div>
      <el-select v-model="quality" size="small" placeholder="Theo mô hình" :disabled="disabled" aria-label="Chất lượng ảnh">
        <el-option label="Theo mô hình" value="" />
        <el-option v-for="item in imageQualityChoices" :key="item.value" :value="item.value" :label="`${item.label} · ${transport('quality', item.value)}`" />
      </el-select>
    </template>
    <p v-if="fallback.length" class="fieldHint">Qua prompt · {{ fallback.map(item => `${fieldLabels[item.field]} ${item.value}`).join(' · ') }}. Kết quả tùy mô hình.</p>
    <modelForm v-model="formOther" :rules="model?.rules" :disabled="disabled" />
  </div>
</template>
<script setup lang="ts">
import { computed } from "vue";
import { ElButton, ElOption, ElSelect } from "element-plus";
import { imagePromptSettings, imageQualityChoices, imageSettingRule, imageSettingViaApi, imageSizeMatchesRatio, imageSizeRatio } from "@toonflow/providers";
import type { NodeMediaModel } from "@toonflow/nodes-scaffold/nodeAi";
import modelForm from "./modelForm.vue";
const props = defineProps<{ sizes: string[]; ratios: string[]; model?: NodeMediaModel; disabled?: boolean; allowDefault?: boolean }>();
const size = defineModel<string>("size", { required: true });
const ratio = defineModel<string>("ratio", { required: true });
const other = defineModel<Record<string, unknown>>("other", { required: true });
const formOther = computed({ get: () => { if (imageSettingRule(props.model, "quality")) return other.value; const { quality: _quality, ...values } = other.value; return values; }, set: values => { other.value = { ...values, ...(!imageSettingRule(props.model, "quality") && other.value.quality !== undefined ? { quality: other.value.quality } : {}) }; } });
const quality = computed({ get: () => typeof other.value.quality === "string" ? other.value.quality : "", set: value => { const next = { ...other.value }; if (value) next.quality = value; else delete next.quality; other.value = next; } });
const selectedSize = computed(() => imageSizeMatchesRatio(size.value, ratio.value) ? size.value : "");
const fallback = computed(() => imagePromptSettings(props.model, { ratio: ratio.value, size: selectedSize.value, other: other.value }));
const fieldLabels = { ratio: "tỷ lệ", size: "độ phân giải", quality: "chất lượng" };
function transport(field: "ratio" | "size" | "quality", value: string) { return imageSettingViaApi(props.model, field, value) ? "Qua API" : "Qua prompt"; }
function selectRatio(value: string) {
  if (!imageSizeMatchesRatio(size.value, value)) {
    size.value = props.sizes.find(item => imageSizeRatio(item) && imageSizeMatchesRatio(item, value) && imageSettingViaApi(props.model, "size", item)) ?? "";
  }
  ratio.value = value;
}
function selectSize(value: string) {
  const fixedRatio = imageSizeRatio(value);
  if (fixedRatio && (!ratio.value || !imageSizeMatchesRatio(value, ratio.value))) {
    ratio.value = props.ratios.find(item => imageSizeMatchesRatio(value, item) && imageSettingViaApi(props.model, "ratio", item))
      ?? (/^[1-9]\d{0,3}:[1-9]\d{0,3}$/.test(fixedRatio) ? fixedRatio : "");
  }
  size.value = value;
}
function ratioStyle(value: string) { const [width = 1, height = 1] = value.split(":").map(Number); return { width: `${14 * Math.min(width / height, 1)}px`, height: `${14 * Math.min(height / width, 1)}px` }; }
</script>
<style scoped lang="scss">
.imageOutputOptions {
  min-width: 0;
  .sectionLabel {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    margin: 12px 0 6px; min-height: 20px; font-size: 12px; font-weight: 600;
    &:first-child { margin-top: 0; }
    .el-button { height: 20px; padding: 0 4px; }
  }
  .optionGrid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 88px), 1fr)); gap: 5px;
    .el-button {
      margin: 0; min-width: 0; height: auto; min-height: 34px; padding: 5px 4px; font-size: 12px;
      :deep(> span) { display: flex; flex-direction: column; justify-content: center; gap: 2px; min-width: 0; max-width: 100%; }
      small { font-size: 9px; line-height: 1; font-weight: 400; }
    }
    .optionLabel {
      display: flex; align-items: center; justify-content: center; gap: 5px;
      max-width: 100%; white-space: normal; overflow-wrap: anywhere;
    }
  }
  .ratioShape { flex-shrink: 0; box-sizing: border-box; border: 1px solid currentColor; border-radius: 2px; }
  .el-select { width: 100%; }
  .fieldHint { margin: 7px 0 0; font-size: 11px; line-height: 1.45; color: var(--el-text-color-secondary); }
}
</style>
