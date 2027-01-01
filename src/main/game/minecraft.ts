import { promises as fs } from 'fs'
import { basename, extname, join, resolve } from 'path'
import * as db from '../db/database'
import { openVfs } from '../package/vfs'
import { detectPackage } from '../package/detector'
import { logger } from '../logger'
import type {
  GameAddDirResult,
  GameDirectoryInfo,
  GameResourceInfo,
  GameResourceKind,
  GameScanResult,
  GameVersionCounts,
  GameVersionInfo,
  GameVersionResources,
  PackageType
} from '@shared/types'

/**
 * 本地 Minecraft 版本与资源识别（v2.3.0）
 *
 * 识别三类「版本」：
 *  1. instances/<目录>/.bsp-instance.json 形式的启动器实例（资源在 <目录>/minecraft 下）；
 *  2. .minecraft/versions/<版本> 形式的版本目录（读取 <版本>.json 判加载器 / inheritsFrom，
 *     PCL 的 Setup.ini 中 VersionArgumentIndieV2 或版本目录内自带资源目录视为版本隔离）；
 *  3. 游戏根目录本身（未隔离时 mods / resourcepacks / shaderpacks 存放处）。
 *
 * 所有目录都只读；自定义添加的目录保存在 settings 表的 `game_dirs` 键里。
 */

const CUSTOM_DIRS_KEY = 'game_dirs'
const PACK_EXT = '.zip'
const MOD_EXT = '.jar'
const GENERIC_NAMES = new Set(['Minecraft Mod', 'Shader Pack', 'Resource Pack', '未知内容包'])
const LANG_FILE_RE = /(^|\/)lang\/[^/]+\.(json|json5|lang|properties|yaml|yml|toml)$/i

// ---------- 基础小工具 ----------

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

async function isDirectory(p: string): Promise<boolean> {
  try {
    return (await fs.stat(p)).isDirectory()
  } catch {
    return false
  }
}

async function readJsonFile(file: string): Promise<Record<string, unknown> | null> {
  try {
    const raw = await fs.readFile(file, 'utf8')
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

async function readDirSafe(dir: string): Promise<import('fs').Dirent[]> {
  try {
    return await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

function samePath(a: string, b: string): boolean {
  const na = resolve(a)
  const nb = resolve(b)
  return process.platform === 'win32' ? na.toLowerCase() === nb.toLowerCase() : na === nb
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

// ---------- 游戏目录清单 ----------

function defaultCandidateDirs(): string[] {
  const env = process.env
  const home = env.USERPROFILE || env.HOME || ''
  const out: string[] = []
  if (env.APPDATA) {
    out.push(join(env.APPDATA, '.minecraft'))
    out.push(join(env.APPDATA, 'minecraft'))
  }
  if (home) {
    out.push(join(home, '.minecraft'))
    if (!env.APPDATA) out.push(join(home, 'Library', 'Application Support', 'minecraft'))
  }
  return out
}

function loadCustomDirs(): string[] {
  const raw = db.getSetting(CUSTOM_DIRS_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => resolve(x))
  } catch {
    return []
  }
}

function saveCustomDirs(list: string[]): void {
  db.setSetting(CUSTOM_DIRS_KEY, JSON.stringify([...new Set(list)]))
}

export async function getGameDirectoryList(): Promise<GameDirectoryInfo[]> {
  const result: GameDirectoryInfo[] = []
  for (const p of defaultCandidateDirs()) {
    if (!result.some((d) => samePath(d.path, p)) && (await isDirectory(p))) {
      result.push({ path: resolve(p), isCustom: false, exists: true })
    }
  }
  for (const p of loadCustomDirs()) {
    if (result.some((d) => samePath(d.path, p))) continue
    result.push({ path: p, isCustom: true, exists: await isDirectory(p) })
  }
  return result
}

/** 目录是否像一个 Minecraft 游戏目录（根目录，或选了包含 .minecraft 的父目录） */
async function looksLikeGameDir(dir: string): Promise<boolean> {
  for (const sub of ['versions', 'instances', 'mods', 'resourcepacks', 'shaderpacks']) {
    if (await isDirectory(join(dir, sub))) return true
  }
  if (await pathExists(join(dir, '.bsp-instance.json'))) return true
  return false
}

// ---------- 资源计数（版本列表用，避免选中才扫描） ----------

async function listModCandidates(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await readDirSafe(dir)) {
    if (!e.isFile() || e.name.startsWith('.')) continue
    if (e.name.toLowerCase().endsWith(MOD_EXT)) out.push(join(dir, e.name))
  }
  return out.sort((a, b) => a.localeCompare(b, 'zh-CN'))
}

async function listPackCandidates(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const e of await readDirSafe(dir)) {
    if (e.name.startsWith('.') || e.name.toLowerCase() === 'desktop.ini') continue
    if (e.isDirectory()) out.push(join(dir, e.name))
    else if (e.isFile() && e.name.toLowerCase().endsWith(PACK_EXT)) out.push(join(dir, e.name))
  }
  return out.sort((a, b) => a.localeCompare(b, 'zh-CN'))
}

async function countVersionResources(gameDir: string): Promise<GameVersionCounts> {
  const [mods, resourcepacks, shaders] = await Promise.all([
    listModCandidates(join(gameDir, 'mods')),
    listPackCandidates(join(gameDir, 'resourcepacks')),
    listPackCandidates(join(gameDir, 'shaderpacks'))
  ])
  return { mods: mods.length, resourcepacks: resourcepacks.length, shaders: shaders.length }
}

// ---------- 版本识别 ----------

interface LoaderInfo {
  loader: string
  loaderVersion: string
}

/** 从 version json 的 libraries 推断加载器种类与版本 */
function detectLoaderFromJson(json: Record<string, unknown> | null): LoaderInfo {
  const libs = Array.isArray(json?.libraries) ? (json?.libraries as unknown[]) : []
  let fabric: LoaderInfo | null = null
  let quilt: LoaderInfo | null = null
  let forge: LoaderInfo | null = null
  let neoforge: LoaderInfo | null = null
  let liteloader: LoaderInfo | null = null
  for (const item of libs) {
    const name = str((item as Record<string, unknown> | null)?.name)
    if (!name) continue
    const parts = name.split(':')
    const ver = parts[2] ?? ''
    if (name.startsWith('net.fabricmc:fabric-loader:') && !fabric) {
      fabric = { loader: 'fabric', loaderVersion: ver }
    } else if (name.startsWith('org.quiltmc:quilt-loader:') && !quilt) {
      quilt = { loader: 'quilt', loaderVersion: ver }
    } else if ((name.startsWith('net.neoforged:neoforge:') || name.startsWith('net.neoforged.fancymodloader:')) && !neoforge) {
      neoforge = { loader: 'neoforge', loaderVersion: ver }
    } else if ((name.startsWith('net.minecraftforge:forge:') || name.startsWith('net.minecraftforge:fmlloader:')) && !forge) {
      // Forge 的库版本形如 "<mc>-<forge>"，展示时只保留 forge 部分
      const clean = parts[1] === 'forge' ? ver.replace(/^[0-9][^:]*-(?=[0-9])/, '') : ver
      forge = { loader: 'forge', loaderVersion: clean }
    } else if (name.startsWith('com.mumfrey:liteloader:') && !liteloader) {
      liteloader = { loader: 'liteloader', loaderVersion: ver }
    }
  }
  return fabric ?? quilt ?? forge ?? neoforge ?? liteloader ?? { loader: '', loaderVersion: '' }
}

/**
 * 版本目录的 mcVersion：沿 inheritsFrom 往上追到最底层（纯原版）版本 id。
 * 例如 fabric-loader-0.20.1-1.21.11 的 inheritsFrom=1.21.11 → 1.21.11。
 */
async function resolveMcVersion(root: string, json: Record<string, unknown> | null, fallback: string): Promise<string> {
  let id = str(json?.id) || fallback
  let inherits = str(json?.inheritsFrom)
  const seen = new Set<string>()
  let hops = 0
  while (inherits && !seen.has(inherits) && hops < 6) {
    seen.add(inherits)
    id = inherits
    const parent = await readJsonFile(join(root, 'versions', inherits, `${inherits}.json`))
    if (!parent) break
    inherits = str(parent.inheritsFrom)
    hops++
  }
  return id
}

/** 解析 PCL 的 Setup.ini（UTF-8 或带 BOM；极少数为 UTF-16，这里折中只按 UTF-8 读并清理） */
async function readPclSetup(versionDir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  let raw = ''
  try {
    raw = await fs.readFile(join(versionDir, 'PCL', 'Setup.ini'), 'utf8')
  } catch {
    return out
  }
  for (const line of raw.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const i = line.indexOf(':')
    if (i <= 0) continue
    const k = line.slice(0, i).trim()
    const v = line.slice(i + 1).trim()
    if (k) out[k] = v
  }
  return out
}

async function scanInstances(root: string, versions: GameVersionInfo[]): Promise<void> {
  const instRoot = join(root, 'instances')
  for (const e of await readDirSafe(instRoot)) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue
    const instDir = join(instRoot, e.name)
    const meta = await readJsonFile(join(instDir, '.bsp-instance.json'))
    const mcDir = join(instDir, 'minecraft')
    const hasMc = await isDirectory(mcDir)
    const hasOwnResources =
      (await isDirectory(join(instDir, 'mods'))) ||
      (await isDirectory(join(instDir, 'resourcepacks'))) ||
      (await isDirectory(join(instDir, 'shaderpacks')))
    if (!meta && !hasMc && !hasOwnResources) continue
    const gameDir = hasMc ? mcDir : instDir
    const id = str(meta?.id) || e.name
    const name = str(meta?.name) || e.name
    const counts = await countVersionResources(gameDir)
    versions.push({
      key: `${resolve(root)}::instance::${e.name}`,
      dirPath: resolve(root),
      gameDir: resolve(gameDir),
      id,
      name,
      mcVersion: str(meta?.mcVersion),
      loader: str(meta?.loader).toLowerCase(),
      loaderVersion: str(meta?.loaderVersion),
      kind: 'instance',
      versionType: '',
      releaseTime: '',
      isolated: true,
      sourcePath: resolve(instDir),
      counts
    })
  }
}

async function scanVersionDirs(root: string, versions: GameVersionInfo[]): Promise<void> {
  const versionsRoot = join(root, 'versions')
  for (const e of await readDirSafe(versionsRoot)) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue
    const versionDir = join(versionsRoot, e.name)
    // 只处理看起来像版本目录的（至少有一个 json 或 jar，避免把无关文件夹列出来）
    const entries = await readDirSafe(versionDir)
    const hasVersionJson = entries.some(
      (x) => x.isFile() && x.name.toLowerCase().endsWith('.json')
    )
    const hasVersionJar = entries.some((x) => x.isFile() && x.name.toLowerCase().endsWith('.jar'))
    if (!hasVersionJson && !hasVersionJar) continue
    let json = await readJsonFile(join(versionDir, `${e.name}.json`))
    if (!json) {
      const cand = entries.find((x) => x.isFile() && x.name.toLowerCase().endsWith('.json'))
      if (cand) json = await readJsonFile(join(versionDir, cand.name))
    }
    const setup = await readPclSetup(versionDir)
    const indie = /^(true|1)$/i.test(setup.VersionArgumentIndie ?? setup.VersionArgumentIndieV2 ?? '')
    const hasLocalResources =
      (await isDirectory(join(versionDir, 'mods'))) ||
      (await isDirectory(join(versionDir, 'resourcepacks'))) ||
      (await isDirectory(join(versionDir, 'shaderpacks')))
    const isolated = indie || hasLocalResources
    const gameDir = isolated ? versionDir : root
    const mcVersion = (await resolveMcVersion(root, json, e.name)) || setup.VersionVanillaName || ''
    const detected = detectLoaderFromJson(json)
    // 兜底：json 里没有 libraries 时，从目录名 / PCL Info 判断加载器
    let loader = detected.loader
    let loaderVersion = detected.loaderVersion
    if (!loader) {
      const fromInfo = /fabric|quilt|forge|neoforge|liteloader/i.exec(setup.Info ?? '')
      loader = fromInfo ? fromInfo[0].toLowerCase() : ''
    }
    if (loader && !loaderVersion && setup.Info) {
      const m = new RegExp(`${loader}\\s*([0-9][^\\s,]*)`, 'i').exec(setup.Info)
      if (m) loaderVersion = m[1]
    }
    const counts = await countVersionResources(gameDir)
    versions.push({
      key: `${resolve(root)}::version::${e.name}`,
      dirPath: resolve(root),
      gameDir: resolve(gameDir),
      id: e.name,
      name: e.name,
      mcVersion,
      loader,
      loaderVersion,
      kind: 'version',
      versionType: str(json?.type),
      releaseTime: str(json?.releaseTime) || setup.ReleaseTime || '',
      isolated,
      sourcePath: resolve(versionDir),
      counts
    })
  }
}

async function scanRootResources(root: string, versions: GameVersionInfo[]): Promise<void> {
  const counts = await countVersionResources(root)
  if (counts.mods + counts.resourcepacks + counts.shaders === 0) return
  versions.push({
    key: `${resolve(root)}::root::__root__`,
    dirPath: resolve(root),
    gameDir: resolve(root),
    id: '__root__',
    name: '游戏根目录（未隔离）',
    mcVersion: '',
    loader: '',
    loaderVersion: '',
    kind: 'root',
    versionType: '',
    releaseTime: '',
    isolated: false,
    sourcePath: resolve(root),
    counts
  })
}

// ---------- 扫描入口 ----------

/** 最近一次扫描的版本索引：game:resources 直接按 key 取，省去重复扫描 */
const versionIndex = new Map<string, GameVersionInfo>()

export async function scanGameVersions(): Promise<GameScanResult> {
  const dirs = await getGameDirectoryList()
  const warnings: string[] = []
  const versions: GameVersionInfo[] = []
  for (const d of dirs) {
    if (!d.exists) {
      if (d.isCustom) warnings.push(`自定义游戏目录已不存在：${d.path}`)
      continue
    }
    try {
      await scanInstances(d.path, versions)
      await scanVersionDirs(d.path, versions)
      await scanRootResources(d.path, versions)
    } catch (e) {
      warnings.push(`扫描失败 ${d.path}：${e instanceof Error ? e.message : String(e)}`)
    }
  }
  const kindOrder: Record<GameVersionInfo['kind'], number> = { instance: 0, version: 1, root: 2 }
  versions.sort((a, b) => {
    if (a.kind !== b.kind) return kindOrder[a.kind] - kindOrder[b.kind]
    if (a.dirPath !== b.dirPath) return a.dirPath.localeCompare(b.dirPath)
    if (a.kind === 'version') {
      const ta = a.releaseTime || ''
      const tb = b.releaseTime || ''
      if (ta !== tb) return tb.localeCompare(ta)
    }
    return a.name.localeCompare(b.name, 'zh-CN')
  })
  versionIndex.clear()
  for (const v of versions) versionIndex.set(v.key, v)
  logger.info(`游戏版本扫描：${dirs.length} 个目录，${versions.length} 个版本`)
  return { dirs, versions, warnings }
}

// ---------- 资源清单 ----------

const resourceCache = new Map<string, { stamp: string; info: GameResourceInfo }>()
const MAX_CACHE = 3000

function stripExt(fileName: string): string {
  const ext = extname(fileName)
  return ext ? fileName.slice(0, -ext.length) : fileName
}

function cleanDisplayName(raw: string): string {
  return raw
    .replace(/§[0-9a-fk-or]/gi, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 160)
}

const KIND_HINT: Record<GameResourceKind, PackageType> = {
  mod: 'mod',
  resourcepack: 'resourcepack',
  shader: 'shader'
}

async function inspectResource(filePath: string, kind: GameResourceKind): Promise<GameResourceInfo> {
  const fileName = basename(filePath)
  let stat: import('fs').Stats | null = null
  try {
    stat = await fs.stat(filePath)
  } catch {
    stat = null
  }
  const sizeBytes = stat?.size ?? 0
  const modifiedAt = stat ? new Date(stat.mtimeMs).toISOString() : ''
  const base: GameResourceInfo = {
    path: filePath,
    fileName,
    kind,
    type: 'unknown',
    name: cleanDisplayName(stripExt(fileName)) || fileName,
    version: '',
    modId: '',
    packFormat: null,
    sizeBytes,
    modifiedAt,
    hasLang: false,
    langFiles: 0,
    error: ''
  }
  const hit = resourceCache.get(filePath)
  const stamp = `${stat ? `${stat.mtimeMs}|${stat.size}` : 'nostat'}|${kind}`
  if (hit && hit.stamp === stamp) return hit.info
  if (!stat) {
    base.error = '无法读取文件信息'
    return base
  }
  try {
    const { vfs } = await openVfs(filePath)
    const det = detectPackage(vfs, KIND_HINT[kind])
    const files = vfs.listFiles()
    const langFiles = files.filter((f) => LANG_FILE_RE.test(f.replace(/\\/g, '/')))
    let name = cleanDisplayName(det.name)
    if (!name || GENERIC_NAMES.has(name)) name = base.name
    let packFormat: number | null = null
    if (vfs.has('pack.mcmeta')) {
      try {
        const mcmeta = JSON.parse(vfs.readText('pack.mcmeta')) as { pack?: { pack_format?: unknown; min_format?: unknown } }
        const raw = mcmeta?.pack?.pack_format ?? mcmeta?.pack?.min_format
        if (typeof raw === 'number') packFormat = raw
        else if (Array.isArray(raw) && typeof raw[0] === 'number') packFormat = raw[0]
      } catch {
        /* pack.mcmeta 不是合法 JSON：忽略格式号 */
      }
    }
    const info: GameResourceInfo = {
      ...base,
      type: det.type,
      name,
      version: det.version,
      modId: det.modId,
      packFormat,
      hasLang: langFiles.length > 0,
      langFiles: langFiles.length
    }
    setResourceCache(filePath, { stamp, info })
    return info
  } catch (e) {
    base.error = e instanceof Error ? e.message : String(e)
    setResourceCache(filePath, { stamp, info: base })
    return base
  }
}

function setResourceCache(filePath: string, entry: { stamp: string; info: GameResourceInfo }): void {
  if (resourceCache.size >= MAX_CACHE) {
    const first = resourceCache.keys().next().value
    if (first !== undefined) resourceCache.delete(first)
  }
  resourceCache.set(filePath, entry)
}

async function mapWithLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++
      if (i >= items.length) return
      out[i] = await fn(items[i])
    }
  })
  await Promise.all(workers)
  return out
}

async function collectResources(dir: string, kind: GameResourceKind): Promise<GameResourceInfo[]> {
  const candidates = kind === 'mod' ? await listModCandidates(dir) : await listPackCandidates(dir)
  const list = await mapWithLimit(candidates, 6, (p) => inspectResource(p, kind))
  return list.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
}

/** 列出某个版本内全部可识别资源（读失败的单条带 error，不影响整体） */
export async function listGameResources(versionKey: string): Promise<GameVersionResources> {
  let version = versionIndex.get(versionKey)
  if (!version) {
    await scanGameVersions()
    version = versionIndex.get(versionKey)
  }
  if (!version) throw new Error('版本不存在或已被移除，请刷新列表后重试')
  if (!(await isDirectory(version.gameDir))) {
    throw new Error(`版本目录已不存在：${version.gameDir}`)
  }
  const dirs = {
    mods: join(version.gameDir, 'mods'),
    resourcepacks: join(version.gameDir, 'resourcepacks'),
    shaders: join(version.gameDir, 'shaderpacks')
  }
  const [mods, resourcepacks, shaders] = await Promise.all([
    collectResources(dirs.mods, 'mod'),
    collectResources(dirs.resourcepacks, 'resourcepack'),
    collectResources(dirs.shaders, 'shader')
  ])
  return { versionKey, mods, resourcepacks, shaders, dirs }
}

// ---------- 自定义游戏目录 ----------

export async function addGameDirectory(rawPath: string): Promise<GameAddDirResult> {
  const input = (rawPath ?? '').trim()
  if (!input) return { ok: false, error: '目录路径为空' }
  let dir = resolve(input)
  if (!(await isDirectory(dir))) return { ok: false, error: '所选路径不是文件夹或已不存在' }
  if (!(await looksLikeGameDir(dir))) {
    const child = join(dir, '.minecraft')
    if (await looksLikeGameDir(child)) dir = child
  }
  if (!(await looksLikeGameDir(dir))) {
    return {
      ok: false,
      error: '这不是有效的 Minecraft 游戏目录（需包含 .minecraft 子目录，或 versions / instances / mods / resourcepacks / shaderpacks 之一）'
    }
  }
  const custom = loadCustomDirs()
  const existing = await getGameDirectoryList()
  if (!existing.some((d) => samePath(d.path, dir))) {
    custom.push(dir)
    saveCustomDirs(custom)
  }
  const scan = await scanGameVersions()
  return { ok: true, scan }
}

export async function removeGameDirectory(rawPath: string): Promise<GameScanResult> {
  const target = (rawPath ?? '').trim()
  if (target) {
    const custom = loadCustomDirs().filter((p) => !samePath(p, target))
    saveCustomDirs(custom)
  }
  return scanGameVersions()
}
