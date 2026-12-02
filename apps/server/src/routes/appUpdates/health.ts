import { Router } from "express";
import { success } from "@/lib/responseFormat";
import u from "@/utils";

export default Router().get("/", (req, res) => {
  res.set("Cache-Control", "no-store").json(success({ ready: true, version: req.app.locals.appVersion, bootId: process.env.TOONFLOW_UPDATE_BOOT_ID || "", pid: process.pid, activeMedia: u.mediaTasks.activeTaskCount(), activeRequests: req.app.locals.updateActiveRequests || 0 }));
});
