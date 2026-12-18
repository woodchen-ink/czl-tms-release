// 更新清单的生成与合并: node --test .github/scripts/
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

import { EXPECTED_PLATFORMS, merge, missingPlatforms, platformsIn, previousFor } from "./manifest.mjs"

const script = join(dirname(fileURLToPath(import.meta.url)), "manifest.mjs")
const TAG = "v2026.12.1"

function dist(files) {
  const dir = mkdtempSync(join(tmpdir(), "manifest-"))
  for (const name of files) {
    writeFileSync(join(dir, name), "bin")
    writeFileSync(join(dir, `${name}.sig`), `sig-of-${name}\n`)
  }
  return dir
}
const WINDOWS = ["CZL-TMS_2026.12.1_x64-setup.exe"]
const MACOS = ["CZL-TMS_2026.12.1_aarch64.app.tar.gz", "CZL-TMS_2026.12.1_x64.app.tar.gz"]

function run(dir, previous) {
  const notes = join(dir, "notes.md")
  writeFileSync(notes, "this run's notes\n")
  const args = [script, dir, TAG, notes, "czl-tms"]
  if (previous) args.push(previous)
  execFileSync("node", args)
  return JSON.parse(readFileSync(join(dir, "latest.json"), "utf8"))
}

test("only the platforms that were built are listed", () => {
  const platforms = platformsIn(dist(WINDOWS), TAG, "czl-tms")
  assert.deepEqual(Object.keys(platforms), ["windows-x86_64"])
  assert.equal(platforms["windows-x86_64"].url, "https://connect.czl.net/dl/czl-tms/v2026.12.1/windows-x64")
  assert.equal(platforms["windows-x86_64"].signature, "sig-of-CZL-TMS_2026.12.1_x64-setup.exe")
  // 没有签名的包不进清单
  const dir = dist([])
  writeFileSync(join(dir, WINDOWS[0]), "bin")
  assert.deepEqual(platformsIn(dir, TAG, "czl-tms"), {})
})

test("the first platform to publish writes a manifest of its own", () => {
  const manifest = run(dist(WINDOWS))
  assert.equal(manifest.version, "2026.12.1")
  assert.equal(manifest.notes, "this run's notes")
  assert.deepEqual(Object.keys(manifest.platforms), ["windows-x86_64"])
})

test("the second platform is merged in and keeps what the first one published", () => {
  const first = dist(WINDOWS)
  const published = run(first)
  // 后到的一方: 先把已发出的清单取回来, 再并进自己的平台
  const second = dist(MACOS)
  const merged = run(second, join(first, "latest.json"))
  assert.deepEqual(Object.keys(merged.platforms).sort(), ["darwin-aarch64", "darwin-x86_64", "windows-x86_64"])
  assert.deepEqual(merged.platforms["windows-x86_64"], published.platforms["windows-x86_64"])
  assert.equal(merged.pub_date, published.pub_date)
  assert.equal(merged.notes, published.notes)
  assert.equal(merged.version, "2026.12.1")
  // 顺序反过来 (macOS 先发) 结果一样
  const macFirst = dist(MACOS)
  run(macFirst)
  const other = run(dist(WINDOWS), join(macFirst, "latest.json"))
  assert.deepEqual(Object.keys(other.platforms).sort(), Object.keys(merged.platforms).sort())
})

test("re-running a platform replaces its own entries only", () => {
  const first = dist(WINDOWS)
  run(first)
  const second = dist(MACOS)
  run(second, join(first, "latest.json"))
  const again = dist(WINDOWS)
  writeFileSync(join(again, `${WINDOWS[0]}.sig`), "new-signature\n")
  const merged = run(again, join(second, "latest.json"))
  assert.equal(merged.platforms["windows-x86_64"].signature, "new-signature")
  assert.equal(Object.keys(merged.platforms).length, 3)
})

test("a manifest of another version, or an unreadable one, is not carried over", () => {
  const old = { version: "2026.12.0", notes: "old", pub_date: "2026-12-17T00:00:00.000Z", platforms: { "darwin-aarch64": { url: "old", signature: "old" } } }
  assert.equal(previousFor(undefined, "2026.12.1"), null)
  const dir = dist([])
  const path = join(dir, "previous.json")
  writeFileSync(path, JSON.stringify(old))
  assert.equal(previousFor(path, "2026.12.1"), null)
  assert.deepEqual(previousFor(path, "2026.12.0"), old)
  writeFileSync(path, "<html>not json</html>")
  assert.equal(previousFor(path, "2026.12.1"), null)
  // 上一版的下载地址不会混进新版本的清单
  writeFileSync(path, JSON.stringify(old))
  const manifest = run(dist(WINDOWS), path)
  assert.deepEqual(Object.keys(manifest.platforms), ["windows-x86_64"])
  assert.equal(manifest.notes, "this run's notes")
})

test("merge keeps the earlier notes and date", () => {
  const now = new Date("2026-12-18T01:00:00.000Z")
  const fresh = merge(null, "1.0.0", "n", { a: 1 }, now)
  assert.deepEqual(fresh, { version: "1.0.0", notes: "n", pub_date: now.toISOString(), platforms: { a: 1 } })
  const later = merge(fresh, "1.0.0", "other", { b: 2 }, new Date("2026-12-18T02:00:00.000Z"))
  assert.deepEqual(later, { version: "1.0.0", notes: "n", pub_date: now.toISOString(), platforms: { a: 1, b: 2 } })
})

test("reports which platforms are still missing from the manifest", () => {
  assert.deepEqual(EXPECTED_PLATFORMS, ["windows-x86_64", "darwin-aarch64", "darwin-x86_64"])
  const windows = dist(WINDOWS)
  run(windows)
  const path = join(windows, "latest.json")
  assert.deepEqual(missingPlatforms(path), ["darwin-aarch64", "darwin-x86_64"])
  assert.equal(execFileSync(process.execPath, [script, "--missing", path], { encoding: "utf8" }), "darwin-aarch64 darwin-x86_64")
  const macos = dist(MACOS)
  run(macos, path)
  const merged = join(macos, "latest.json")
  assert.deepEqual(missingPlatforms(merged), [])
  assert.equal(execFileSync(process.execPath, [script, "--missing", merged], { encoding: "utf8" }), "")
  // 只有一个 macOS 架构出了更新包: 还不算齐
  const half = dist([MACOS[0]])
  run(half, path)
  assert.deepEqual(missingPlatforms(join(half, "latest.json")), ["darwin-x86_64"])
  // 读不出来的清单按全缺算
  writeFileSync(path, "<html>")
  assert.deepEqual(missingPlatforms(path), EXPECTED_PLATFORMS)
  assert.deepEqual(missingPlatforms(join(windows, "nope.json")), EXPECTED_PLATFORMS)
})
