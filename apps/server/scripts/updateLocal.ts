import { resolve } from "node:path";
import { mkdir, writeAtomic } from "@toonflow/file";
import { beginUpdate, checkSource } from "../src/utils/appUpdates";
import { jsonFile, updateRoot } from "../src/utils/appUpdates/shared";
import type { UpdateJob } from "../src/utils/appUpdates/shared";
import appVersion from "../../../appVersion.json";

async function updateLocal() {
  if (process.argv.includes("--help")) {
    console.log("Nâng cấp Toonflow mà không cần commit hoặc Git stash.\nCách dùng: bun updateLocal.js [http://127.0.0.1:3000]\nServer hiện tại phải đang chạy bằng bun run start:server. Thay đổi cục bộ được sao lưu và ghép trong thư mục riêng.");
    return;
  }
  const base = new URL(process.argv[2] || "http://127.0.0.1:3000");
  if (base.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(base.hostname) || base.username || base.password || base.pathname !== "/" || base.search || base.hash) throw new Error("Chỉ dùng địa chỉ HTTP của server Toonflow trên máy này.");
  const response = await fetch(`${base.origin}/api/appUpdates/status`, { headers: { Origin: base.origin, "X-Toonflow-Workspace": "1" }, signal: AbortSignal.timeout(15000) });
  const result = await response.json() as { code?: number; message?: string; data?: { supported: boolean; managed: boolean; directory: string; dataDirectory: string; branch: string; updateDirectory?: string } };
  const status = result.data;
  if (!response.ok || result.code !== 200 || !status?.supported || !status.managed) throw new Error(result.message || "Hãy khởi động bản server từ Git bằng bun run start:server trước khi nâng cấp.");
  process.env.TOONFLOW_APP_DIRECTORY = status.directory;
  process.env.TOONFLOW_DATA_DIR = status.dataDirectory;
  process.env.TOONFLOW_SERVER_PORT = base.port || "80";
  process.env.TOONFLOW_UPDATE_MANAGED = "1";
  process.env.TOONFLOW_UPDATE_ROOT = status.updateDirectory || updateRoot(status.dataDirectory);
  console.log(`Đang kiểm tra repo tùy chỉnh, nhánh ${status.branch}…`);
  const candidate = await checkSource(status.dataDirectory, "custom", status.branch);
  if (!candidate.available) { console.log("Nhánh này đã được cập nhật đầy đủ."); return; }
  const workerSource = process.env.TOONFLOW_BOOTSTRAP_WORKER;
  if (!workerSource) throw new Error("Hãy dùng tệp updateLocal.js đã được đóng gói trong plugins/dist.");
  const root = process.env.TOONFLOW_UPDATE_ROOT;
  const worker = resolve(root, "bootstrap", "updateProcess.js");
  await mkdir(resolve(root, "bootstrap"), { recursive: true, mode: 0o700 });
  await writeAtomic(worker, workerSource, { mode: 0o600 });
  const job = await beginUpdate(status.dataDirectory, "custom", candidate.commit, appVersion.version, worker);
  console.log("Đã bắt đầu nâng cấp. Đóng cửa sổ này không hủy tiến trình cập nhật.");
  let phase = "";
  while (true) {
    const current = await jsonFile<UpdateJob | null>(resolve(root, "job.json"), null);
    if (!current || current.id !== job.id) throw new Error("Không đọc được trạng thái giao dịch cập nhật.");
    if (phase !== current.phase) { console.log(current.phase); phase = current.phase; }
    if (!current.running) {
      if (current.sourceBackup) console.log(`Bản sao mã nguồn cục bộ: ${current.sourceBackup}`);
      if (current.error) throw new Error(current.error);
      console.log(`Đã nâng cấp và chạy lại server tại ${base.origin}`);
      return;
    }
    await new Promise(done => setTimeout(done, 2000));
  }
}
await updateLocal().catch(cause => { console.error(cause instanceof Error ? cause.message : String(cause)); process.exitCode = 1; });
