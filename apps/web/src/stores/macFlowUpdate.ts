import { shallowRef } from "vue";
import { ElNotification } from "element-plus";
import http from "@/lib/http";
import { updatePath, type UpdateAction, type UpdateSnapshot } from "../../../../scripts/macFlowUpdateProtocol";

export const macFlowUpdate = shallowRef<UpdateSnapshot | null>(null);
export const macFlowUpdatePending = shallowRef(false);
export const macFlowUpdateError = shallowRef("");
export const macFlowUpdateLocal = typeof window !== "undefined" && ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);

export function registerMacFlowUpdate() {
  if (!macFlowUpdateLocal) return () => {};
  const controller = new AbortController();
  let activity = 0;
  let notified = "";
  let refreshing = false;
  const markActive = (event: Event) => { if (event.isTrusted && !document.hidden) activity = Date.now(); };
  const activities = ["pointerdown", "keydown", "input"];
  for (const name of activities) window.addEventListener(name, markActive, { capture: true, passive: true });
  async function refresh() {
    if (refreshing || controller.signal.aborted) return;
    refreshing = true;
    try {
      const active = Date.now() - activity < 15_000;
      const state = await http<UpdateSnapshot | null>({
        method: "GET", url: updatePath, signal: controller.signal, timeout: 4000,
        headers: active ? { "x-macflow-active": "1" } : undefined,
      });
      if (!state) return;
      if (macFlowUpdate.value && state.current !== macFlowUpdate.value.current) {
        window.location.reload();
        return;
      }
      macFlowUpdate.value = state;
      if (state.latest && state.latest !== state.current && state.latest !== notified) {
        notified = state.latest;
        ElNotification.info({
          title: state.latestVersion !== state.currentVersion && state.latestVersion ? "Có bản MacFlow v" + state.latestVersion : "Có bản sửa MacFlow mới · " + state.latest.slice(0, 8),
          message: state.automatic ? "MacFlow sẽ tự cài khi công việc đang chạy hoàn tất." : "Mở Cài đặt → Giới thiệu → Cập nhật bản tùy chỉnh để xem và áp dụng.",
        });
      }
    } catch {
      // The listener briefly disappears while the launcher switches versions.
    } finally {
      refreshing = false;
    }
  }
  void refresh();
  const timer = window.setInterval(() => void refresh(), 5000);
  return () => {
    controller.abort();
    window.clearInterval(timer);
    for (const name of activities) window.removeEventListener(name, markActive, true);
  };
}

export async function changeMacFlowUpdate(action: UpdateAction) {
  if (macFlowUpdatePending.value) return;
  macFlowUpdatePending.value = true;
  macFlowUpdateError.value = "";
  try {
    await http({ method: "POST", url: updatePath, data: action });
    if (macFlowUpdate.value && action.type !== "automatic") {
      macFlowUpdate.value = {
        ...macFlowUpdate.value,
        phase: action.type === "install" ? "building" : "checking",
        message: action.type === "branch" ? "Đang lưu nhánh cập nhật…" : undefined,
        ...(action.type === "branch" ? { latest: undefined, latestVersion: undefined, commitsBehind: undefined, changes: undefined } : {}),
      };
    }
  } catch (cause) {
    macFlowUpdateError.value = cause instanceof Error ? cause.message : "Không thực hiện được thao tác cập nhật.";
  } finally {
    macFlowUpdatePending.value = false;
  }
}
