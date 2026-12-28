// 用仓库内的临时目录运行命令（默认 .build-tmp）。
//
// 为什么需要：
//  - Windows 安全软件会锁住系统 %TEMP% 里的 esbuild 临时可执行文件，vite 构建结束时
//    删除它会报 `remove ...\Temp\esbuild-xxxx: Access is denied`（产物其实已生成，但退出码为 1）；
//  - MSVC cl.exe 生成 /Z7 调试记录时，若默认 %TEMP% 写入受限会报 D8050。
// 把 TEMP/TMP 指到仓库内可写目录即可稳定构建，不依赖用户手工设置环境变量。
//
// 用法：node scripts/with-local-temp.mjs vite build
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = resolve(root, ".build-tmp");
mkdirSync(tmp, { recursive: true });

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.error("usage: node scripts/with-local-temp.mjs <command> [args...]");
  process.exit(2);
}

// shell: true 以便 Windows 上解析 npm 的 .cmd shim 与 PATH
const r = spawnSync(cmd, args, {
  stdio: "inherit",
  shell: true,
  cwd: root,
  env: { ...process.env, TEMP: tmp, TMP: tmp },
});
if (r.error) {
  console.error(r.error.message);
  process.exit(1);
}
process.exit(r.status ?? 1);
