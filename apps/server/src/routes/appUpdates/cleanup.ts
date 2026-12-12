import { Router } from "express";
import { z } from "zod";
import { dirname } from "node:path";
import u from "@/utils";
import { success } from "@/lib/responseFormat";
import { validateFields } from "@/lib/middleware";

export default Router().post("/", validateFields({ id: z.string().regex(/^(versions|snapshots):[a-f0-9-]{36}$/), confirmation: z.string().max(100) }), async (req, res) => {
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("Dọn dữ liệu chỉ dành cho kết nối cục bộ."), { status: 403 });
  await u.appUpdates.cleanupEntry(dirname(u.conf.path), req.body.id, req.body.confirmation);
  res.json(success(null, "Đã xóa mục được chọn."));
});
