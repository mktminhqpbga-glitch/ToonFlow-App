<template>
  <section v-if="library" class="characterPage" aria-labelledby="characterTitle">
    <header>
      <div class="libraryTitle">
        <component :is="IconUsersGroup" :size="22" aria-hidden="true" />
        <h1 id="characterTitle">Kho nhân vật</h1>
      </div>
      <div class="pageActions">
        <el-button :icon="IconRefresh" aria-label="Làm mới kho nhân vật" :loading="loading" @click="library.load(true)" />
        <el-button :icon="IconUpload" :loading="uploading" @click="files?.click()">Thêm ảnh có sẵn</el-button>
        <el-button type="primary" :icon="IconPlus" @click="creating = true">Tạo nhân vật</el-button>
      </div>
    </header>
    <input ref="files" type="file" accept="image/*" multiple hidden @change="addImages" />
    <el-alert v-if="error" :title="error" type="error" :closable="false" showIcon />
    <characterCards :records="records" :error="loadError" :loading="loading" />
    <characterCreator v-if="creating" v-model="creating" :context="pageContext" />
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from "vue";
import { IconPlus, IconRefresh, IconUpload, IconUsersGroup } from "@tabler/icons-vue";
import { useCharacterLibrary, type CharacterRecord } from "@toonflow/node-shared/characterReferences";
import { getMediaMimeType } from "@toonflow/node-shared/mediaTypes";
import type { StudioContext } from "@toonflow/node-shared/studioContext";
import characterCards from "./characterCards.vue";
import characterCreator from "./characterCreator.vue";

const props = defineProps<{ pageContext: StudioContext }>();
const library = useCharacterLibrary();
const records = library?.records ?? ref<CharacterRecord[]>([]);
const loadError = library?.error ?? ref("");
const loading = library?.loading ?? ref(false);
const creating = ref(false);
const uploading = ref(false);
const error = ref("");
const files = ref<HTMLInputElement>();
onMounted(() => { void library?.load(true); });
async function addImages(event: Event) {
  const input = event.target as HTMLInputElement;
  const images = [...input.files ?? []].filter(image => getMediaMimeType(image).startsWith("image/"));
  input.value = "";
  if (!images.length || !library || uploading.value) return;
  uploading.value = true;
  error.value = "";
  try {
    const references = await Promise.all(images.map(image => props.pageContext.upload(image)));
    if (library.directory.value === props.pageContext.directory) library.save(references);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Không tải được ảnh."; }
  finally { uploading.value = false; }
}
</script>
<style scoped>
.characterPage { display: grid; gap: 18px; padding: 4px 0 20px; }
.characterPage > header, .libraryTitle, .pageActions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.characterPage > header { justify-content: space-between; padding-bottom: 12px; border-bottom: 1px solid var(--el-border-color-lighter); }
.libraryTitle { gap: 10px; }
h1 { font-size: 24px; margin: 0; }
.pageActions .el-button { margin: 0; }
</style>
