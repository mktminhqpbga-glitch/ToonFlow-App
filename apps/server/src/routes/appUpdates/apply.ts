import { Router } from "express";
import { z } from "zod";
import { dirname } from "node:path";
import u from "@/utils";
import { success } from "@/lib/responseFormat";
import { validateFields } from "@/lib/middleware";

export default Router().post("/", validateFields({ source: z.enum(["official", "custom"]), commit: z.string().regex(/^[a-f0-9]{40}$/) }), async (req, res) => {
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("Cập nhật chỉ dành cho kết nối cục bộ."), { status: 403 });
  if (req.app.locals.desktop) throw new Error("Bản desktop đóng gói cần trình cập nhật gói cài đặt.");
  res.json(success(await u.appUpdates.beginUpdate(dirname(u.conf.path), req.body.source, req.body.commit, req.app.locals.appVersion || "2.0.12")));
});
