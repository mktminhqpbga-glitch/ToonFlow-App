<template>
  <studioPlugin kind="video" :pageContext="pageContext">
    <template #videoTools="{ context, result, preferredModel }">
      <videoRetakeEditor trigger allowUpload :context="context" :preferredModel="preferredModel"
        :initialSource="result?.mediaType === 'video' ? { url: result.path, mimeType: result.mimeType } : undefined"
        :canSave="!!pageContext" saveLabel="Lưu vào kho" :save="video => context.saveAsset(video)" />
    </template>
  </studioPlugin>
</template>
<script setup lang="ts">
import studioPlugin from "@toonflow/node-shared/studioPlugin";
import type { StudioContext } from "@toonflow/node-shared/studioContext";
import videoRetakeEditor from "@toonflow/node-video/videoRetakeEditor";
defineProps<{ pageContext?: StudioContext }>();
</script>
