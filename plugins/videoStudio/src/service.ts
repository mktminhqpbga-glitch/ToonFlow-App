import { isStudioQueueAction, studioQueueAction, stopStudioQueues, type StudioQueueHost } from "@toonflow/node-shared/studioQueue";
import { isStyleLibraryAction, styleLibraryAction, type StyleLibraryHost } from "@toonflow/node-shared/styleLibrary";

export default { validateConfig() { return {}; }, createTools() { return []; } };
export function pageAction(action: string, args: Record<string, unknown>, host: StudioQueueHost & StyleLibraryHost) {
  if (isStyleLibraryAction(action)) return styleLibraryAction(action, args, host);
  if (!isStudioQueueAction(action)) throw new Error("Xưởng video chưa hỗ trợ thao tác này.");
  return studioQueueAction(action, args, host, "video");
}
export const disposePage = stopStudioQueues;
