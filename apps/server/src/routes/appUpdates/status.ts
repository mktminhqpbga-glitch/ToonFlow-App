import { Router } from "express";
import u from "@/utils";
import { success } from "@/lib/responseFormat";
import { dirname } from "node:path";

export default Router().get("/", async (req, res) => {
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("Cập nhật chỉ dành cho kết nối cục bộ."), { status: 403 });
  res.set("Cache-Control", "no-store").json(success(await u.appUpdates.updateStatus(dirname(u.conf.path), !!req.app.locals.desktop)));
});
