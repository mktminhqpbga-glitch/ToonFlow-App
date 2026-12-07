<template>
  <el-dialog :modelValue="host.picking.value" title="Chọn ảnh nhân vật" width="min(760px, calc(100vw - 24px))"
    appendToBody @update:modelValue="visible => { if (!visible) host.closePick(); }" destroyOnClose>
    <characterCards :records="host.library.records.value" :loading="host.library.loading.value"
      :error="host.library.error.value" selecting @select="host.closePick" />
  </el-dialog>
  <el-dialog v-model="host.saving.value" title="Lưu vào Kho nhân vật" width="min(480px, calc(100vw - 24px))" appendToBody
    :showClose="!host.savingBusy.value" :closeOnClickModal="false" :closeOnPressEscape="!host.savingBusy.value">
    <div class="characterSaveFields">
      <p>{{ host.sourceImages.value.length }} ảnh đã chọn</p>
      <label>Nhân vật
        <el-select v-model="host.existingId.value" :emptyValues="[null, undefined]" :disabled="host.savingBusy.value" filterable>
          <el-option label="Nhân vật mới" value="" />
          <el-option v-for="character in host.library.records.value" :key="character.id" :label="character.name" :value="character.id" />
        </el-select>
      </label>
      <label v-if="!host.existingId.value">Tên nhân vật
        <el-input v-model="host.characterName.value" maxlength="120" :disabled="host.savingBusy.value" @keyup.enter="host.commitSave" />
      </label>
      <el-alert v-if="host.saveError.value" type="error" :title="host.saveError.value" :closable="false" showIcon />
    </div>
    <template #footer>
      <el-button :disabled="host.savingBusy.value" @click="host.saving.value = false">Đóng</el-button>
      <el-button type="primary" :loading="host.savingBusy.value" :disabled="!host.existingId.value && !host.characterName.value.trim()"
        @click="host.commitSave">Lưu ảnh</el-button>
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import type { provideCharacterLibrary } from "@/lib/characterLibrary";
import characterCards from "./characterCards.vue";
defineProps<{ host: ReturnType<typeof provideCharacterLibrary> }>();
</script>
<style scoped>
.characterSaveFields, .characterSaveFields label { display: grid; gap: 8px; }
.characterSaveFields { gap: 12px; }
p { margin: 0; color: var(--el-text-color-secondary); }
</style>
