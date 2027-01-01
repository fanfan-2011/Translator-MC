import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Boxes,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  HardDrive,
  Layers,
  Palette,
  Play,
  Puzzle,
  RefreshCw,
  Sparkles,
  X,
  type LucideIcon
} from 'lucide-react'
import type {
  GameDirectoryInfo,
  GameResourceInfo,
  GameResourceKind,
  GameScanResult,
  GameVersionInfo,
  GameVersionKind,
  GameVersionResources
} from '@shared/types'
import { api } from '../../api'
import { useApp } from '../../stores/app'
import { PACKAGE_LABEL, displayVersion, formatBytes, formatTime } from '../../lib/status'
import { Badge, Button, Checkbox, Chip, CodeChip, EmptyState, Spinner } from '../ui'

/**
 * 游戏版本页（v2.3.0）：
 * 左侧列出自动识别到的 .minecraft / 启动器实例 / 版本，点击任一版本，
 * 右侧立刻展示该版本内的模组、资源包、光影包及其名称 / 版本 / 大小等信息；
 * 勾选后一键导入并开始翻译（复用现有的创建项目 + 导入链路）。
 */

const LOADER_LABEL: Record<string, string> = {
  fabric: 'Fabric',
  quilt: 'Quilt',
  forge: 'Forge',
  neoforge: 'NeoForge',
  liteloader: 'LiteLoader'
}

const VERSION_TYPE_LABEL: Record<string, string> = {
  release: '正式版',
  snapshot: '快照版',
  old_beta: '旧测试版',
  old_alpha: '旧开发版'
}

const KIND_LABEL: Record<GameVersionKind, string> = {
  instance: '启动器实例',
  version: '游戏版本',
  root: '游戏根目录'
}

const KIND_BADGE: Record<GameVersionKind, string> = {
  instance: 'bg-accent-soft text-accent',
  version: 'bg-primary-soft text-primary-ink',
  root: 'bg-sunken text-muted'
}

interface ResourceGroupDef {
  kind: GameResourceKind
  label: string
  icon: LucideIcon
  empty: string
}

const GROUPS: ResourceGroupDef[] = [
  { kind: 'mod', label: '模组', icon: Puzzle, empty: 'mods 目录里没有 .jar 模组' },
  { kind: 'resourcepack', label: '资源包', icon: Palette, empty: 'resourcepacks 目录里没有资源包（.zip 或文件夹）' },
  { kind: 'shader', label: '光影包', icon: Sparkles, empty: 'shaderpacks 目录里没有光影包（.zip 或文件夹）' }
]

function errMsg(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e)
  return raw
    .replace(/^Error invoking remote method '[^']+':\s*/, '')
    .replace(/^Error:\s*/, '')
}

function sameDir(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

function loaderText(v: GameVersionInfo): string {
  if (v.kind === 'root') return '未隔离（根目录资源）'
  if (!v.loader) return v.kind === 'version' ? '原版' : '未检测到'
  const name = LOADER_LABEL[v.loader] ?? v.loader
  return v.loaderVersion ? `${name} ${v.loaderVersion}` : name
}

function resourcesOf(res: GameVersionResources | null, kind: GameResourceKind): GameResourceInfo[] {
  if (!res) return []
  if (kind === 'mod') return res.mods
  if (kind === 'resourcepack') return res.resourcepacks
  return res.shaders
}

export function GameVersionsPanel(): JSX.Element {
  const toastMsg = useApp((s) => s.toastMsg)
  const projects = useApp((s) => s.projects)
  const loadProjects = useApp((s) => s.loadProjects)
  const openProject = useApp((s) => s.openProject)
  const llmConfig = useApp((s) => s.llmConfig)

  const [scan, setScan] = useState<GameScanResult | null>(null)
  const [scanning, setScanning] = useState(false)
  const [activeKey, setActiveKey] = useState('')
  const [res, setRes] = useState<GameVersionResources | null>(null)
  const [resLoading, setResLoading] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [importing, setImporting] = useState(false)
  const [addingDir, setAddingDir] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const reqSeq = useRef(0)

  const applyScan = useCallback((s: GameScanResult): void => {
    setScan(s)
    setActiveKey((prev) => {
      if (s.versions.some((v) => v.key === prev)) return prev
      return s.versions[0]?.key ?? ''
    })
  }, [])

  const refresh = useCallback(async (): Promise<void> => {
    setScanning(true)
    try {
      applyScan(await api.gameScan())
      setReloadTick((t) => t + 1)
    } catch (e) {
      toastMsg(`扫描本地游戏失败：${errMsg(e)}`, 'error')
    } finally {
      setScanning(false)
    }
  }, [applyScan, toastMsg])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // 选择版本后读取该版本的资源清单
  useEffect(() => {
    setSelected(new Set())
    if (!activeKey) {
      setRes(null)
      setResLoading(false)
      return
    }
    const seq = ++reqSeq.current
    let cancelled = false
    setRes(null)
    setResLoading(true)
    api
      .gameResources(activeKey)
      .then((r) => {
        if (!cancelled && seq === reqSeq.current) setRes(r)
      })
      .catch((e) => {
        if (!cancelled && seq === reqSeq.current) {
          toastMsg(`读取版本资源失败：${errMsg(e)}`, 'error')
        }
      })
      .finally(() => {
        if (!cancelled && seq === reqSeq.current) setResLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeKey, reloadTick, toastMsg])

  const versions = scan?.versions ?? []
  const activeVersion = versions.find((v) => v.key === activeKey) ?? null
  const allResources = useMemo(
    () => (res ? [...res.mods, ...res.resourcepacks, ...res.shaders] : []),
    [res]
  )
  const selectedCount = selected.size

  const toggle = (path: string): void => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const toggleGroup = (kind: GameResourceKind, on: boolean): void => {
    const paths = resourcesOf(res, kind).map((r) => r.path)
    setSelected((prev) => {
      const next = new Set(prev)
      for (const p of paths) {
        if (on) next.add(p)
        else next.delete(p)
      }
      return next
    })
  }

  const toggleAll = (on: boolean): void => {
    setSelected(on ? new Set(allResources.map((r) => r.path)) : new Set())
  }

  const addDir = async (): Promise<void> => {
    if (addingDir) return
    setAddingDir(true)
    try {
      const picks = await api.gameSelectDir()
      if (picks.length === 0) return
      const r = await api.gameAddDir(picks[0])
      if (!r.ok || !r.scan) {
        toastMsg(r.error || '添加游戏目录失败', 'error')
        return
      }
      applyScan(r.scan)
      setReloadTick((t) => t + 1)
      toastMsg('已添加游戏目录', 'success')
    } catch (e) {
      toastMsg(`添加游戏目录失败：${errMsg(e)}`, 'error')
    } finally {
      setAddingDir(false)
    }
  }

  const removeDir = async (dir: GameDirectoryInfo): Promise<void> => {
    try {
      applyScan(await api.gameRemoveDir(dir.path))
      setReloadTick((t) => t + 1)
      toastMsg('已移除自定义游戏目录', 'success')
    } catch (e) {
      toastMsg(`移除游戏目录失败：${errMsg(e)}`, 'error')
    }
  }

  const importSelected = async (): Promise<void> => {
    if (!res || !activeVersion || selectedCount === 0 || importing) return
    const paths = allResources.filter((r) => selected.has(r.path)).map((r) => r.path)
    const baseName =
      activeVersion.mcVersion && !activeVersion.name.includes(activeVersion.mcVersion)
        ? `${activeVersion.name}（MC ${activeVersion.mcVersion}）`
        : activeVersion.name
    const taken = new Set(projects.map((p) => p.name))
    let projectName = baseName
    let n = 2
    while (taken.has(projectName)) projectName = `${baseName} (${n++})`
    setImporting(true)
    try {
      const project = await api.createProject(projectName)
      const result = await api.importFiles(
        paths,
        project.id,
        undefined,
        llmConfig.targetLanguage || 'zh_cn'
      )
      const translatable = result.entries.filter(
        (e) => e.status !== 'builtin' && e.sourceText.trim() !== ''
      ).length
      await loadProjects()
      if (translatable > 0) {
        useApp.setState({ autoTranslateProjectId: project.id })
        toastMsg(
          `已导入 ${result.stats.packageCount} 个资源，提取 ${result.entries.length} 条文本`,
          'success'
        )
      } else {
        useApp.setState({ autoTranslateProjectId: null })
        toastMsg(
          `已导入 ${result.stats.packageCount} 个资源，但没有提取到可翻译的文本`,
          'info'
        )
      }
      await openProject(project.id)
    } catch (e) {
      toastMsg(`导入失败：${errMsg(e)}`, 'error')
    } finally {
      setImporting(false)
    }
  }

  const allChecked = allResources.length > 0 && allResources.every((r) => selected.has(r.path))
  const someChecked = allResources.some((r) => selected.has(r.path))
  const translatableCount = allResources.filter((r) => r.hasLang).length

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* 顶栏 */}
      <div className="flex h-[71px] shrink-0 items-center gap-4 rounded-tl-panel border-b border-line bg-surface-2 px-4">
        <span className="text-lg font-semibold text-ink">游戏版本</span>
        <Chip>{`共 ${versions.length} 个版本`}</Chip>
        <div className="h-7 w-px shrink-0 rounded-full bg-line" />
        <Button onClick={() => void refresh()} disabled={scanning}>
          {scanning ? (
            <Spinner className="h-3.5 w-3.5" />
          ) : (
            <RefreshCw className="h-4 w-4" strokeWidth={1.8} />
          )}
          刷新
        </Button>
        <Button onClick={() => void addDir()} disabled={addingDir}>
          <FolderPlus className="h-4 w-4" strokeWidth={1.8} />
          添加游戏目录
        </Button>
        <div className="min-w-0 flex-1" />
        <span className="hidden shrink-0 text-sm text-muted-3 xl:block">
          自动识别 .minecraft 与启动器实例
        </span>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* 左侧：版本列表 */}
        <aside className="flex w-[330px] shrink-0 flex-col border-r border-line bg-surface">
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {!scan && scanning ? (
              <div className="flex items-center gap-2 px-2 py-6 text-sm text-muted">
                <Spinner className="h-4 w-4" />
                正在扫描本地游戏…
              </div>
            ) : null}

            {scan && scan.dirs.length === 0 ? (
              <div className="rounded-input border border-dashed border-line-2 px-3 py-4 text-xs leading-relaxed text-muted">
                没有在常见位置找到 .minecraft 目录。点击上方「添加游戏目录」手动指定。
              </div>
            ) : null}

            {scan?.dirs.map((dir) => {
              const list = versions.filter((v) => sameDir(v.dirPath, dir.path))
              return (
                <div key={dir.path} className="mb-3">
                  <div className="flex items-center gap-1.5 px-1 pb-1">
                    <HardDrive className="h-3.5 w-3.5 shrink-0 text-muted-3" strokeWidth={1.8} />
                    <span
                      className="truncate-1 flex-1 text-2xs font-semibold text-muted-2"
                      title={dir.path}
                    >
                      {dir.path}
                    </span>
                    {dir.isCustom ? (
                      <button
                        type="button"
                        title="移除自定义游戏目录"
                        onClick={() => void removeDir(dir)}
                        className="app-nodrag flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-3 transition-colors hover:bg-hover hover:text-danger"
                      >
                        <X className="h-3 w-3" strokeWidth={2} />
                      </button>
                    ) : null}
                  </div>

                  {!dir.exists ? (
                    <div className="px-1 text-xs text-muted-4">目录已不存在</div>
                  ) : list.length === 0 ? (
                    <div className="px-1 text-xs text-muted-4">这个目录里没有识别到版本</div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {list.map((v) => {
                        const active = v.key === activeKey
                        return (
                          <button
                            key={v.key}
                            type="button"
                            onClick={() => setActiveKey(v.key)}
                            className={`w-full rounded-input border px-2.5 py-2 text-left transition-colors ${
                              active
                                ? 'border-primary-line bg-primary-soft'
                                : 'border-transparent hover:bg-hover'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span
                                className={`truncate-1 flex-1 text-sm font-semibold ${
                                  active ? 'text-ink' : 'text-ink-2'
                                }`}
                                title={v.name}
                              >
                                {v.name}
                              </span>
                              <Badge className={`shrink-0 ${KIND_BADGE[v.kind]}`}>
                                {KIND_LABEL[v.kind]}
                              </Badge>
                            </div>
                            <div className="truncate-1 mt-1 text-2xs text-muted">
                              {v.mcVersion ? `MC ${v.mcVersion} · ` : ''}
                              {loaderText(v)}
                              {v.isolated ? ' · 版本隔离' : ''}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-2xs text-muted-3">
                              <span>{`模组 ${v.counts.mods}`}</span>
                              <span>{`资源包 ${v.counts.resourcepacks}`}</span>
                              <span>{`光影包 ${v.counts.shaders}`}</span>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}

            {scan?.warnings.length ? (
              <div className="mt-2 rounded-input border border-line-2 bg-sunken px-2.5 py-2 text-2xs leading-relaxed text-muted">
                {scan.warnings.map((w, i) => (
                  <div key={i} className="break-words">
                    {w}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </aside>

        {/* 右侧：所选版本的资源 */}
        <section className="flex min-w-0 flex-1 flex-col bg-surface">
          {!activeVersion ? (
            scanning ? (
              <EmptyState
                icon={<Gamepad2 className="h-6 w-6" strokeWidth={1.7} />}
                title="正在扫描本地游戏…"
                description="正在查找 .minecraft 与启动器实例，请稍候。"
              />
            ) : (
              <EmptyState
                icon={<Gamepad2 className="h-6 w-6" strokeWidth={1.7} />}
                title="没有检测到本地游戏版本"
                description="没有在常见位置（%APPDATA%\.minecraft 等）找到游戏，或目录里还没有版本。可手动添加 .minecraft 文件夹（或包含它的目录）。"
                action={
                  <Button variant="primary" onClick={() => void addDir()} disabled={addingDir}>
                    <FolderPlus className="h-4 w-4" strokeWidth={1.8} />
                    添加游戏目录
                  </Button>
                }
              />
            )
          ) : (
            <>
              {/* 版本信息 */}
              <div className="flex shrink-0 flex-col gap-2 border-b border-line px-4 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Boxes className="h-4 w-4 shrink-0 text-link" strokeWidth={1.8} />
                  <span
                    className="truncate-1 text-base font-semibold text-ink"
                    title={activeVersion.name}
                  >
                    {activeVersion.name}
                  </span>
                  <Badge className={`shrink-0 ${KIND_BADGE[activeVersion.kind]}`}>
                    {KIND_LABEL[activeVersion.kind]}
                  </Badge>
                  {activeVersion.isolated ? (
                    <Badge className="shrink-0 bg-sunken text-muted">版本隔离</Badge>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                  {activeVersion.mcVersion ? (
                    <span>
                      MC 版本：<span className="text-ink-2">{activeVersion.mcVersion}</span>
                    </span>
                  ) : null}
                  <span>
                    加载器：<span className="text-ink-2">{loaderText(activeVersion)}</span>
                  </span>
                  {activeVersion.versionType && VERSION_TYPE_LABEL[activeVersion.versionType] ? (
                    <span>
                      版本类型：
                      <span className="text-ink-2">
                        {VERSION_TYPE_LABEL[activeVersion.versionType]}
                      </span>
                    </span>
                  ) : null}
                  {activeVersion.releaseTime && formatTime(activeVersion.releaseTime) !== '—' ? (
                    <span>发布于 {formatTime(activeVersion.releaseTime)}</span>
                  ) : null}
                </div>
                <div
                  className="flex min-w-0 items-center gap-1.5 text-2xs text-muted-4"
                  title={activeVersion.gameDir}
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                  <span className="truncate-1 font-machine">{activeVersion.gameDir}</span>
                </div>
              </div>

              {/* 操作条 */}
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface-2 px-4 py-2">
                <Checkbox
                  checked={allChecked}
                  indeterminate={someChecked && !allChecked}
                  onChange={(v) => toggleAll(v)}
                  disabled={!res || resLoading || allResources.length === 0}
                  title="全选 / 取消全选"
                />
                <span className="text-xs font-medium text-muted">全选</span>
                <span className="text-xs text-muted-2">{`已选 ${selectedCount} / ${allResources.length}`}</span>
                {res && allResources.length > 0 ? (
                  <Chip className="shrink-0">{`含可翻译文本 ${translatableCount} 个`}</Chip>
                ) : null}
                <div className="min-w-0 flex-1" />
                <Button
                  variant="primary"
                  onClick={() => void importSelected()}
                  disabled={importing || selectedCount === 0}
                >
                  {importing ? (
                    <Spinner className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                  {selectedCount > 0 ? `导入并翻译所选（${selectedCount}）` : '导入并翻译所选'}
                </Button>
              </div>

              {/* 资源清单 */}
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                {resLoading ? (
                  <div className="flex items-center gap-2 py-8 text-sm text-muted">
                    <Spinner className="h-4 w-4" />
                    正在读取版本资源…
                  </div>
                ) : !res ? (
                  <div className="py-8 text-sm text-muted">未能读取资源清单，请点击「刷新」重试。</div>
                ) : allResources.length === 0 ? (
                  <EmptyState
                    icon={<Layers className="h-6 w-6" strokeWidth={1.7} />}
                    title="这个版本没有可导入的资源"
                    description={`已检查 mods / resourcepacks / shaderpacks：${activeVersion.gameDir}`}
                  />
                ) : (
                  GROUPS.map((group) => {
                    const items = resourcesOf(res, group.kind)
                    const GroupIcon = group.icon
                    const groupAll = items.length > 0 && items.every((r) => selected.has(r.path))
                    const groupSome = items.some((r) => selected.has(r.path))
                    return (
                      <div key={group.kind} className="mb-5 last:mb-0">
                        <div className="mb-1.5 flex min-w-0 items-center gap-2">
                          <Checkbox
                            checked={groupAll}
                            indeterminate={groupSome && !groupAll}
                            onChange={(v) => toggleGroup(group.kind, v)}
                            disabled={items.length === 0}
                            title={`全选${group.label}`}
                          />
                          <GroupIcon className="h-4 w-4 shrink-0 text-link" strokeWidth={1.8} />
                          <span className="shrink-0 text-sm font-semibold text-ink">{group.label}</span>
                          <span className="shrink-0 text-xs text-muted-3">{`${items.length} 个`}</span>
                          <div className="min-w-0 flex-1" />
                          <span
                            className="truncate-1 max-w-[45%] font-machine text-2xs text-muted-4"
                            title={res.dirs[`${group.kind}s`]}
                          >
                            {res.dirs[`${group.kind}s`]}
                          </span>
                        </div>
                        {items.length === 0 ? (
                          <div className="rounded-input border border-dashed border-line-2 px-3 py-2 text-xs text-muted-4">
                            {group.empty}
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1.5">
                            {items.map((r) => (
                              <ResourceRow
                                key={r.path}
                                item={r}
                                checked={selected.has(r.path)}
                                onToggle={() => toggle(r.path)}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function ResourceRow({
  item: r,
  checked,
  onToggle
}: {
  item: GameResourceInfo
  checked: boolean
  onToggle: () => void
}): JSX.Element {
  const ver = displayVersion(r.version)
  return (
    <div
      role="presentation"
      onClick={onToggle}
      className={`flex cursor-pointer items-center gap-2.5 rounded-input border px-2.5 py-2 transition-colors ${
        checked ? 'border-primary-line bg-primary-soft' : 'border-line hover:bg-hover'
      }`}
    >
      <Checkbox checked={checked} onChange={() => onToggle()} title={`选择 ${r.name}`} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate-1 text-sm font-semibold text-ink" title={r.name}>
            {r.name}
          </span>
          {ver ? (
            <CodeChip className="shrink-0" title={`版本 ${ver}`}>{`v${ver}`}</CodeChip>
          ) : null}
          <Badge className="shrink-0 bg-sunken text-muted">{PACKAGE_LABEL[r.type]}</Badge>
          {r.packFormat !== null ? (
            <Badge className="shrink-0 bg-sunken text-muted">{`格式 ${r.packFormat}`}</Badge>
          ) : null}
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-2 text-2xs text-muted">
          <span className="truncate-1 font-machine" title={r.fileName}>
            {r.fileName}
          </span>
          {r.modId ? (
            <span className="truncate-1 shrink-0 max-w-[40%]" title={`Mod ID: ${r.modId}`}>
              {`ID: ${r.modId}`}
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5 text-2xs">
        <span className="text-muted-3" title={r.sizeBytes > 0 ? undefined : '文件夹资源包不统计体积'}>
          {r.sizeBytes > 0 ? formatBytes(r.sizeBytes) : '—'}
        </span>
        {r.error ? (
          <span className="text-[color:var(--tsm-st-failed-fg)]" title={r.error}>
            读取失败
          </span>
        ) : r.hasLang ? (
          <span className="text-primary-ink">{`${r.langFiles} 个语言文件`}</span>
        ) : (
          <span className="text-[color:var(--tsm-st-attention-fg)]">无可翻译文本</span>
        )}
      </div>
    </div>
  )
}
