import { isStudioQueueAction, studioQueueAction, stopStudioQueues, type StudioQueueHost } from "@toonflow/node-shared/studioQueue";

export default { validateConfig() { return {}; }, createTools() { return []; } };
export function pageAction(action: string, args: Record<string, unknown>, host: StudioQueueHost) {
  if (!isStudioQueueAction(action)) throw new Error("Xưởng ảnh chưa hỗ trợ thao tác này.");
  return studioQueueAction(action, args, host, "image");
}
export const disposePage = stopStudioQueues;
