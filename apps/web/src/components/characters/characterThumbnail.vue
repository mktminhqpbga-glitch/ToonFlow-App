<template>
  <span ref="element" class="characterThumbnail">
    <img v-if="url" :src="url" alt="" />
    <component v-else :is="IconUser" :size="24" aria-hidden="true" />
  </span>
</template>
<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import { IconUser } from "@tabler/icons-vue";
import { useCharacterLibrary } from "@toonflow/node-shared/characterReferences";
import type { StudioReference } from "@toonflow/node-shared/studioContext";

const props = defineProps<{ image: StudioReference }>();
const library = useCharacterLibrary();
const element = ref<HTMLElement>();
const visible = ref(false);
const url = computed(() => library?.previews.get(props.image.path));
let observer: IntersectionObserver | undefined;
onMounted(() => {
  if (!element.value || !globalThis.IntersectionObserver) { visible.value = true; return; }
  observer = new IntersectionObserver(entries => {
    if (entries[0]?.isIntersecting) { visible.value = true; observer?.disconnect(); }
  }, { rootMargin: "100px" });
  observer.observe(element.value);
});
watch([visible, () => props.image], ([shown, image]) => { if (shown) void library?.preview(image); });
onScopeDispose(() => observer?.disconnect());
</script>
<style scoped>
.characterThumbnail {
  display: grid;
  place-items: center;
  overflow: hidden;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
}
img { display: block; width: 100%; height: 100%; object-fit: cover; }
</style>
