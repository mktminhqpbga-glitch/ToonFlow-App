import { $ } from "bun";
import { readdir, rm } from "@toonflow/file";
import { resolve } from "node:path";

const projectDir = resolve(import.meta.dirname, "../../..");

// ACT: Bun 1.3.14 在 Linux 的 --filter 会误读小驼峰目录；修复后可复用根目录的批量构建命令。
for (const group of ["nodes", "tools", "ext"]) {
  const groupDirectory = resolve(projectDir, "packages", group);
  await rm(resolve(projectDir, "build", group), { recursive: true, force: true });
  for (const entry of await readdir(groupDirectory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    console.log(`[Toonflow] Đang biên dịch ${group}/${entry.name}`);
    await $`${process.execPath} run build`
      .cwd(resolve(groupDirectory, entry.name))
      .env({ ...process.env, NODE_ENV: "production" });
  }
}

console.log("[Toonflow] Đang biên dịch giao diện ứng dụng");
await $`${process.execPath} run build`.cwd(resolve(projectDir, "apps/web"));
console.log("[Toonflow] Đang biên dịch server và đóng gói thông tin bản build");
await $`${process.execPath} run build`.cwd(resolve(projectDir, "apps/server"));
