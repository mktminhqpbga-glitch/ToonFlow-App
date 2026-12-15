import { Router } from "express";
import { z } from "zod";
import { dirname } from "node:path";
import u from "@/utils";
import { success } from "@/lib/responseFormat";
import { validateFields } from "@/lib/middleware";

export default Router().post("/", validateFields({ source: z.enum(["official", "custom"]), branch: z.string().min(1).max(180).optional() }), async (req, res) => {
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("Cập nhật chỉ dành cho kết nối cục bộ."), { status: 403 });
  res.set("Cache-Control", "no-store").json(success(await u.appUpdates.checkSource(dirname(u.conf.path), req.body.source, req.body.branch)));
});
