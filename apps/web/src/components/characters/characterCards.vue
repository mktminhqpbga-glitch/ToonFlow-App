<template>
  <div class="characterCards">
    <el-input v-model="query" clearable :prefixIcon="IconSearch" placeholder="Tìm nhân vật" aria-label="Tìm nhân vật" />
    <el-alert v-if="error" :title="error" type="error" :closable="false" showIcon />
    <p v-else-if="loading && !records.length" role="status">Đang tải kho nhân vật…</p>
    <el-empty v-else-if="!matches.length" :description="query.trim() ? 'Không tìm thấy nhân vật.' : 'Kho chưa có nhân vật.'" />
    <div v-if="matches.length" class="characterGrid">
      <el-card v-for="character in matches" :key="character.id" shadow="never" :bodyStyle="{ padding: '12px' }">
        <div class="characterHeading">
          <strong :title="character.name">{{ character.name }}</strong>
          <small>{{ character.images.length }} ảnh</small>
        </div>
        <div class="characterPhotos">
          <button v-for="(photo, index) in character.images" :key="photo.path" type="button"
            :aria-label="(selecting ? 'Chọn ' : 'Xem ') + photo.label" :title="photo.label" @click="openPhoto(photo)">
            <characterThumbnail :image="photo" />
            <span v-if="character.images.length > 1">Ảnh {{ index + 1 }}</span>
          </button>
        </div>
      </el-card>
    </div>
    <el-image-viewer v-if="imageUrl" teleported :urlList="[imageUrl]" @close="imageUrl = ''" />
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import { IconSearch } from "@tabler/icons-vue";
import { useCharacterLibrary, type CharacterRecord } from "@toonflow/node-shared/characterReferences";
import type { StudioReference } from "@toonflow/node-shared/studioContext";
import characterThumbnail from "./characterThumbnail.vue";

const props = defineProps<{ records: CharacterRecord[]; loading?: boolean; error?: string; selecting?: boolean }>();
const emit = defineEmits<{ select: [image: StudioReference] }>();
const library = useCharacterLibrary();
const query = ref("");
const imageUrl = ref("");
const matches = computed(() => props.records.filter(item => item.name.toLocaleLowerCase("vi").includes(query.value.trim().toLocaleLowerCase("vi"))));
async function openPhoto(photo: StudioReference) {
  if (props.selecting) { emit("select", photo); return; }
  await library?.preview(photo);
  imageUrl.value = library?.previews.get(photo.path) ?? "";
}
</script>
<style scoped>
.characterCards { display: grid; gap: 16px; min-width: 0; }
.characterCards > .el-input { width: min(100%, 320px); }
.characterGrid { display: grid; align-items: start; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 235px), 1fr)); }
.characterHeading { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 10px; }
.characterHeading strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
small { flex: none; color: var(--el-text-color-secondary); }
.characterPhotos { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.characterPhotos > button { display: grid; gap: 4px; padding: 0; border: 0; border-radius: var(--el-border-radius-base); background: transparent; color: inherit; font: inherit; font-size: 11px; cursor: pointer; }
.characterPhotos > button:first-child { grid-column: span 3; }
.characterPhotos > button > .characterThumbnail { width: 100%; aspect-ratio: 1; border-radius: var(--el-border-radius-base); }
.characterPhotos > button:first-child > .characterThumbnail { aspect-ratio: 4 / 3; }
</style>
