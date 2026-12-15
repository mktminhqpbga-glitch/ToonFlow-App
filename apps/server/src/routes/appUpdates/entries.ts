import { Router } from "express";
import { dirname } from "node:path";
import u from "@/utils";
import { success } from "@/lib/responseFormat";

export default Router().get("/", async (req, res) => {
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("Dọn dữ liệu chỉ dành cho kết nối cục bộ."), { status: 403 });
  res.set("Cache-Control", "no-store").json(success(await u.appUpdates.cleanupEntries(dirname(u.conf.path))));
});
