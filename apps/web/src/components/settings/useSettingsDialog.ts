import { defineAsyncComponent, ref, watch } from "vue";

export const settings = defineAsyncComponent(() => import("./index.vue"));

export function useSettingsDialog() {
  const settingsVisible = ref(false);
  const settingsOpened = ref(false);
  const settingsDialog = ref<InstanceType<typeof settings>>();
  let pendingPanel: string | undefined;

  function openSettingsPanel(panel?: string) {
    settingsOpened.value = true;
    if (!panel) settingsVisible.value = true;
    else if (settingsDialog.value) settingsDialog.value.openPanel(panel);
    else pendingPanel = panel;
  }

  watch(settingsDialog, dialog => {
    if (!dialog || !pendingPanel) return;
    const panel = pendingPanel;
    pendingPanel = undefined;
    dialog.openPanel(panel);
  });

  return { settingsVisible, settingsOpened, settingsDialog, openSettingsPanel };
}
