// 把 Tauri 的打包产物改成固定的文件名收到一个目录里 (只收最终产物: 安装包、更新包与它们的签名)。
// 用法: node collect.mjs <bundle 目录> <版本号> <架构 x64|aarch64> <输出目录>
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs"
import { join } from "node:path"

const [bundleDir, version, arch, outDir] = process.argv.slice(2)
if (!bundleDir || !version || !arch || !outDir) {
  console.error("usage: collect.mjs <bundleDir> <version> <arch> <outDir>")
  process.exit(1)
}
mkdirSync(outDir, { recursive: true })
const base = `CZL-TMS_${version}_${arch}`

/** 目录里第一个以 suffix 结尾的文件 */
function find(dir, suffix) {
  if (!existsSync(dir)) return null
  const name = readdirSync(dir).find((file) => file.endsWith(suffix))
  return name ? join(dir, name) : null
}

// [来源目录, 来源后缀, 输出文件名, 是否必须有]
const wanted = [
  ["nsis", "-setup.exe", `${base}-setup.exe`, process.platform === "win32"],
  ["nsis", "-setup.exe.sig", `${base}-setup.exe.sig`, false],
  ["dmg", ".dmg", `${base}.dmg`, process.platform === "darwin"],
  ["macos", ".app.tar.gz", `${base}.app.tar.gz`, false],
  ["macos", ".app.tar.gz.sig", `${base}.app.tar.gz.sig`, false],
]
let copied = 0
for (const [dir, suffix, name, required] of wanted) {
  const source = find(join(bundleDir, dir), suffix)
  if (!source) {
    if (required) {
      console.error(`缺少产物: ${dir}/*${suffix}`)
      process.exit(1)
    }
    continue
  }
  copyFileSync(source, join(outDir, name))
  console.log(name)
  copied += 1
}
if (copied === 0) {
  console.error("没有找到任何产物")
  process.exit(1)
}
