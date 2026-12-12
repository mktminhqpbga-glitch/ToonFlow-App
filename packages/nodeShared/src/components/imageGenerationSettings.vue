<template>
  <el-popover v-model:visible="settingsVisible" trigger="click" placement="top-start" width="min(340px, calc(100vw - 24px))" :disabled="disabled" :showArrow="false" :popperStyle="{ padding: '14px' }">
    <template #reference>
      <el-button class="settingsButton" text size="small" :disabled="disabled" :aria-expanded="settingsVisible" aria-label="Thông số tạo ảnh" :title="settingsLabel">
        <span v-if="ratio" class="ratioShape" :style="ratioStyle(ratio)" aria-hidden="true" />
        <span class="settingsLabel">{{ settingsLabel }}</span>
        <component :is="settingsVisible ? IconChevronDown : IconChevronUp" :size="14" aria-hidden="true" />
      </el-button>
    </template>
    <div class="generationSettings nodrag nopan nowheel" @pointerdown.stop @mousedown.stop @dblclick.stop @keydown.stop @wheel.stop>
      <imageOutputOptions v-model:size="size" v-model:ratio="ratio" v-model:other="other" :model="model" :sizes="sizes" :ratios="ratios" :disabled="disabled" allowDefault />
    </div>
  </el-popover>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { ElButton, ElPopover } from "element-plus";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-vue";
import type { NodeMediaModel } from "@toonflow/nodes-scaffold/runtime";
import imageOutputOptions from "./imageOutputOptions.vue";
import { imageQualityChoices, imageSizeMatchesRatio } from "@toonflow/providers";

defineProps<{ sizes: string[]; ratios: string[]; model?: NodeMediaModel; disabled?: boolean }>();
const settingsVisible = ref(false);
const size = defineModel<string>("size", { required: true });
const ratio = defineModel<string>("ratio", { required: true });
const other = defineModel<Record<string, unknown>>("other", { required: true });
const qualityLabel = computed(() => typeof other.value.quality === "string" ? imageQualityChoices.find(item => item.value === other.value.quality)?.label || other.value.quality : "");
const settingsLabel = computed(() => {
  const selectedSize = imageSizeMatchesRatio(size.value, ratio.value) ? size.value : "";
  return [ratio.value, selectedSize, qualityLabel.value].filter(Boolean).join(" · ") || "Theo mô hình";
});

function ratioStyle(value: string) {
  const [width = 1, height = 1] = value.split(":").map(Number);
  return { width: `${16 * Math.min(width / height, 1)}px`, height: `${16 * Math.min(height / width, 1)}px` };
}
</script>

<style scoped lang="scss">
.ratioShape {
  display: inline-block;
  flex-shrink: 0;
  border: 1px solid currentColor;
  border-radius: 2px;
  box-sizing: border-box;
}

.settingsButton {
  flex: 0 1 auto;
  min-width: 0;
  :deep(> span) { gap: 5px; min-width: 0; }
  :deep(svg) { flex-shrink: 0; }
}

.settingsLabel { overflow: hidden; text-overflow: ellipsis; }
.generationSettings { text-align: left; max-height: min(620px,70dvh); overflow: auto; }
</style>
