// 生成 Tauri 更新插件读的清单 latest.json (作为 Release 附件上传, 经 CZL Connect 的别名 update-manifest 分发)。
// 用法: node manifest.mjs <产物目录> <标签名> <更新说明文件> <下载标识>
//
// 清单里的下载地址指向 CZL Connect 的固定版本地址 (https://connect.czl.net/dl/<标识>/<标签>/<别名>),
// 所以别名必须与 Connect 发布源里登记的一致 (见 README 与源码仓库的 docs/desktop-release.md)。
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const [dir, tag, notesFile, slug] = process.argv.slice(2)
if (!dir || !tag || !slug) {
  console.error("usage: manifest.mjs <dir> <tag> <notesFile> <slug>")
  process.exit(1)
}
const version = tag.replace(/^v/, "")
const base = `https://connect.czl.net/dl/${slug}/${tag}`

// Tauri 的平台键 → [更新包文件名, Connect 别名]
const targets = {
  "windows-x86_64": [`CZL-TMS_${version}_x64-setup.exe`, "windows-x64"],
  "darwin-aarch64": [`CZL-TMS_${version}_aarch64.app.tar.gz`, "macos-arm64-update"],
  "darwin-x86_64": [`CZL-TMS_${version}_x64.app.tar.gz`, "macos-x64-update"],
}
const platforms = {}
for (const [platform, [file, alias]] of Object.entries(targets)) {
  const signature = join(dir, `${file}.sig`)
  if (!existsSync(join(dir, file)) || !existsSync(signature)) continue
  platforms[platform] = {
    signature: readFileSync(signature, "utf8").trim(),
    url: `${base}/${alias}`,
  }
}
if (Object.keys(platforms).length === 0) {
  console.error("没有带签名的更新包, 无法生成更新清单")
  process.exit(1)
}
const notes = notesFile && existsSync(notesFile) ? readFileSync(notesFile, "utf8").trim() : ""
writeFileSync(
  join(dir, "latest.json"),
  JSON.stringify({ version, notes, pub_date: new Date().toISOString(), platforms }, null, 2)
)
console.log(`latest.json: ${version} (${Object.keys(platforms).join(", ")})`)
