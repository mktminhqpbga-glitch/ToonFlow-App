<template>
  <div ref="element" class="studioPreview">
    <p v-if="error" role="alert">{{ error }}</p>
    <img v-else-if="url && media.mimeType.startsWith('image/')" :src="url" :alt="label" loading="lazy" />
    <video v-else-if="url" :src="url" :aria-label="label" controls preload="metadata" />
    <a v-if="url" :href="url" :download="media.path.split('/').at(-1)">Tải bản gốc</a>
  </div>
</template>
<script setup lang="ts">
import { onMounted, onScopeDispose, ref, watch } from "vue";
import type { StudioContext, StudioReference } from "../studioContext";
const props = defineProps<{ context: StudioContext; media: Pick<StudioReference, "path" | "mimeType">; label: string }>();
const url = ref("");
const error = ref("");
const element = ref<HTMLElement>();
const visible = ref(false);
let observer: IntersectionObserver | undefined;
onMounted(() => { if (!globalThis.IntersectionObserver) { visible.value = true; return; } observer = new IntersectionObserver(entries => { visible.value = entries[0]?.isIntersecting ?? false; }, { rootMargin: "100px" }); if (element.value) observer.observe(element.value); });
onScopeDispose(() => observer?.disconnect());
watch(() => [props.context.directory, props.media.path, props.media.mimeType, visible.value], async (_value, _old, cleanup) => {
  url.value = "";
  error.value = "";
  if (!visible.value) return;
  let disposed = false;
  const asset = props.context.files.acquireUrl?.(props.media.path, props.media.mimeType);
  cleanup(() => { disposed = true; asset?.release(); });
  if (!asset) return;
  try { const value = await asset.url; if (!disposed) url.value = value; }
  catch (cause) { if (!disposed) error.value = cause instanceof Error ? cause.message : "Không mở được tài nguyên."; }
}, { immediate: true });
</script>
<style scoped lang="scss">
.studioPreview {
  min-height: 80px;
  img, video { width: 100%; max-height: 300px; object-fit: contain; border-radius: 10px; background: var(--el-fill-color-light); }
  a { display: inline-block; margin-top: 8px; color: var(--el-color-primary); }
}
</style>
