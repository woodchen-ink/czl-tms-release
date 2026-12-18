// 生成 Tauri 更新插件读的清单 latest.json (作为 Release 附件上传, 经 CZL Connect 的别名 update-manifest 分发)。
// 用法: node manifest.mjs <产物目录> <标签名> <更新说明文件> <下载标识> [已有的清单文件]
//       node manifest.mjs --missing <清单文件>    打印清单里还缺的平台 (发布摘要里提示用)
//
// 各平台分开构建、分开发布: 每次只知道产物目录里那几个平台。给了"已有的清单"(同一个版本、另一个平台先发出的那份)
// 就把自己的平台条目并进去 —— 版本号、说明、发布时间沿用先发的那份, 平台条目取并集 (自己这次的覆盖同名的)。
// 已有清单不是这个版本的 (或读不出来) 就不沿用: 新版本的清单里只有已经发出来的平台, 不混进上一版的下载地址
// (清单只有一个版本号, 混进去会让那个平台反复"更新"到旧包)。
//
// 清单里的下载地址指向 CZL Connect 的固定版本地址 (https://connect.czl.net/dl/<标识>/<标签>/<别名>),
// 所以别名必须与 Connect 发布源里登记的一致 (见 README)。
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

// Tauri 的平台键 → [更新包文件名, Connect 别名]
function targets(version) {
  return {
    "windows-x86_64": [`CZL-TMS_${version}_x64-setup.exe`, "windows-x64"],
    "darwin-aarch64": [`CZL-TMS_${version}_aarch64.app.tar.gz`, "macos-arm64-update"],
    "darwin-x86_64": [`CZL-TMS_${version}_x64.app.tar.gz`, "macos-x64-update"],
  }
}

/** 一个完整的版本要有的全部平台 */
export const EXPECTED_PLATFORMS = Object.keys(targets(""))

/** 清单里还缺哪些平台 (读不出来的清单 = 全缺) */
export function missingPlatforms(path) {
  let platforms = {}
  try {
    platforms = JSON.parse(readFileSync(path, "utf8")).platforms ?? {}
  } catch {
    platforms = {}
  }
  return EXPECTED_PLATFORMS.filter((platform) => !platforms[platform]?.url || !platforms[platform]?.signature)
}

/** 产物目录里带签名的更新包 → 平台条目 */
export function platformsIn(dir, tag, slug) {
  const version = tag.replace(/^v/, "")
  const base = `https://connect.czl.net/dl/${slug}/${tag}`
  const platforms = {}
  for (const [platform, [file, alias]] of Object.entries(targets(version))) {
    const signature = join(dir, `${file}.sig`)
    if (!existsSync(join(dir, file)) || !existsSync(signature)) continue
    platforms[platform] = {
      signature: readFileSync(signature, "utf8").trim(),
      url: `${base}/${alias}`,
    }
  }
  return platforms
}

/** 读已有的清单; 不存在、读不出、不是这个版本的都返回 null */
export function previousFor(path, version) {
  if (!path || !existsSync(path)) return null
  try {
    const previous = JSON.parse(readFileSync(path, "utf8"))
    const usable =
      previous && previous.version === version && previous.platforms && typeof previous.platforms === "object"
    return usable ? previous : null
  } catch {
    return null
  }
}

/** 合成清单: 有同版本的旧清单就沿用它的说明与发布时间, 平台条目取并集 */
export function merge(previous, version, notes, platforms, now = new Date()) {
  if (!previous) return { version, notes, pub_date: now.toISOString(), platforms }
  return {
    version,
    notes: typeof previous.notes === "string" ? previous.notes : notes,
    pub_date: typeof previous.pub_date === "string" ? previous.pub_date : now.toISOString(),
    platforms: { ...previous.platforms, ...platforms },
  }
}

function main() {
  // node manifest.mjs --missing <清单文件>: 打印还缺的平台 (空格分隔; 不缺就什么都不打印)
  if (process.argv[2] === "--missing") {
    process.stdout.write(missingPlatforms(process.argv[3]).join(" "))
    return
  }
  const [dir, tag, notesFile, slug, previousFile] = process.argv.slice(2)
  if (!dir || !tag || !slug) {
    console.error("usage: manifest.mjs <dir> <tag> <notesFile> <slug> [previousManifest]")
    process.exit(1)
  }
  const version = tag.replace(/^v/, "")
  const platforms = platformsIn(dir, tag, slug)
  if (Object.keys(platforms).length === 0) {
    console.error("没有带签名的更新包, 无法生成更新清单")
    process.exit(1)
  }
  const notes = notesFile && existsSync(notesFile) ? readFileSync(notesFile, "utf8").trim() : ""
  const previous = previousFor(previousFile, version)
  const manifest = merge(previous, version, notes, platforms)
  writeFileSync(join(dir, "latest.json"), JSON.stringify(manifest, null, 2))
  const mine = Object.keys(platforms).join(", ")
  const all = Object.keys(manifest.platforms).join(", ")
  console.log(`latest.json: ${version}; this run: ${mine}; in the manifest: ${all}`)
}

// 被测试引入时不执行
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) main()
