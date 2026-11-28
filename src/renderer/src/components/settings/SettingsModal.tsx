import { useEffect, useState } from 'react'
import { Check, Download, Monitor, Moon, Plus, Sun, Upload, Zap } from 'lucide-react'
import {
  PROVIDER_PRESETS,
  TARGET_LANGUAGES,
  isProviderIdTaken,
  nextProviderId,
  type LLMConfig,
  type LLMProviderConfig,
  type ModelInfo
} from '@shared/types'
import { api } from '../../api'
import { requestUpdateFlow } from '../update/UpdateFlowHost'
import { useApp } from '../../stores/app'
import {
  Badge,
  Button,
  Checkbox,
  CodeChip,
  Collapsible,
  Field,
  Input,
  Modal,
  SectionCard,
  SegmentedControl,
  Select,
  Slider,
  Spinner,
  Tooltip
} from '../ui'
import { HiddenStateIcon, RefreshIcon, VisibleStateIcon } from '../icons'

/**
 * 设置 —— 信息架构按「AI 提供商 / 翻译偏好 / 高级设置（折叠）/ 外观」组织：
 * 常用项常驻可见，批处理与限速参数收进默认折叠的高级设置，减轻视觉负担。
 *
 * AI 提供商支持同时保存多个：列表里点选圆点即切换当前生效项（API 配置随之切换），
 * 「添加提供商」可套用预设模板或完全自定义 ID / 名称 / Endpoint / 密钥 / 模型；
 * 供应商 ID 在本机必须唯一，重复时立即在字段下方提示并阻止保存。
 *
 * 视觉全部走 design/UI-SPEC.md 的语义令牌（不写死颜色、不写 dark: 变体）,
 * 字段级说明统一收进标签旁的 ? Tooltip。
 */

/**
 * Temperature 的滑块范围取 0–2：这个值在 `main/llm/provider.ts` 里是**直接透传给模型接口**的，
 * OpenAI 兼容协议普遍允许 0–2。限制到 0–1 等于凭空削掉一个重构前就存在的能力
 * （老界面的数字输入框就是 min=0 / max=2），所以这里只做「输入合法性」收敛，不收缩能力。
 */
const TEMP_MIN = 0
const TEMP_MAX = 2
const TEMP_STEP = 0.05

/** 仅兜住脏值（NaN / 负数 / 超过协议上限），任何合法取值原样保留 */
const clampTemp = (v: number): number =>
  Math.max(TEMP_MIN, Math.min(TEMP_MAX, Number.isFinite(v) ? v : 0.7))

/** 0.7 / 0.75 这样显示，不补多余的 0 */
const formatTemp = (v: number): string => String(Number(clampTemp(v).toFixed(2)))

/**
 * 让扁平字段（endpoint / apiKey / model）始终等于当前生效提供商的值。
 * 后端保存时也会做同样的事；这里同步一份是为了界面上的「未配置 AI 服务」、
 * 目标语言保存等操作立刻拿到正确配置。
 */
function withActiveSynced(cfg: LLMConfig): LLMConfig {
  const providers = Array.isArray(cfg.providers) ? cfg.providers : []
  const active = providers.find((p) => p.id === cfg.activeProviderId) ?? providers[0]
  return {
    ...cfg,
    providers,
    activeProviderId: active?.id ?? '',
    provider: 'openai-compatible',
    endpoint: active?.endpoint ?? '',
    apiKey: active?.apiKey ?? '',
    model: active?.model ?? ''
  }
}

const DUPLICATE_ID_MSG = '供应商 ID 已存在，请确保供应商 ID 唯一'

export function SettingsModal(): JSX.Element {
  const open = useApp((s) => s.settingsOpen)
  const setOpen = useApp((s) => s.setSettingsOpen)
  const llmConfig = useApp((s) => s.llmConfig)
  const theme = useApp((s) => s.theme)
  const setTheme = useApp((s) => s.setTheme)
  const toastMsg = useApp((s) => s.toastMsg)
  // ---- v2.1.0：检查更新（需求 11）+ 配置导出 / 导入（需求 4、5）----
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [configBusy, setConfigBusy] = useState(false)

  const checkUpdateNow = async (): Promise<void> => {
    setCheckingUpdate(true)
    try {
      const r = await api.checkUpdate()
      if (r.best) {
        // 关掉设置弹窗，让顶层更新流程（详情 → 配置）独占界面
        setOpen(false)
        requestUpdateFlow(r)
      } else {
        toastMsg(`已是最新版本（当前 ${r.current}）`, 'info')
      }
    } catch (e) {
      toastMsg(`检查更新失败：${e instanceof Error ? e.message : String(e)}`, 'error')
    } finally {
      setCheckingUpdate(false)
    }
  }

  const doExportConfig = async (): Promise<void> => {
    setConfigBusy(true)
    try {
      const r = await api.exportConfig()
      if (r.cancelled) return
      if (!r.ok) {
        toastMsg(r.error ?? '导出配置失败', 'error')
        return
      }
      const c = r.counts
      toastMsg(
        `配置已导出：术语表 ${c?.glossary ?? 0} 条、翻译记忆 ${c?.memory ?? 0} 条${
          c?.apiKeyIncluded ? `，API Key 为${c.apiKeyEncrypted ? '本机加密' : '未加密'}形式` : ''
        }`,
        'success'
      )
    } finally {
      setConfigBusy(false)
    }
  }

  const doImportConfig = async (): Promise<void> => {
    setConfigBusy(true)
    try {
      const r = await api.importConfig()
      if (r.cancelled) return
      if (!r.ok) {
        toastMsg(r.error ?? '导入配置失败', 'error')
        return
      }
      toastMsg(
        `配置已导入：设置 ${r.settingsApplied?.length ?? 0} 项、术语 +${r.glossaryAdded ?? 0}、记忆 ${
          r.memoryUpserted ?? 0
        }${r.glossarySkipped ? `（跳过重复 ${r.glossarySkipped}）` : ''}`,
        'success'
      )
      if (r.warnings?.length) toastMsg(r.warnings[0], 'info')
      // 让界面立刻反映刚导入的配置
      try {
        const cfg = (await api.getLlmConfig()) as LLMConfig
        setForm(withActiveSynced({ ...cfg, temperature: clampTemp(cfg.temperature) }))
        const s = (await api.getSettings()) as { theme?: 'light' | 'dark' | 'system' }
        if (s?.theme) setTheme(s.theme)
      } catch {
        /* 刷新失败不影响导入结果 */
      }
    } finally {
      setConfigBusy(false)
    }
  }

  const [form, setForm] = useState<LLMConfig>(llmConfig)
  /** 正在新增 / 编辑的提供商；null 表示编辑器关闭 */
  const [draft, setDraft] = useState<LLMProviderConfig | null>(null)
  /** 正在编辑的提供商原 ID；null 表示新增 */
  const [editTargetId, setEditTargetId] = useState<string | null>(null)
  const [idError, setIdError] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [models, setModels] = useState<ModelInfo[]>([])
  const [loadingModels, setLoadingModels] = useState(false)
  const [testing, setTesting] = useState(false)
  const [showKey, setShowKey] = useState(false)

  const resetEditor = (): void => {
    setDraft(null)
    setEditTargetId(null)
    setIdError('')
    setModels([])
    setShowKey(false)
  }

  useEffect(() => {
    if (!open) return
    setForm(withActiveSynced({ ...llmConfig, temperature: clampTemp(llmConfig.temperature) }))
    setDraft(null)
    setEditTargetId(null)
    setIdError('')
    setConfirmDeleteId(null)
    setModels([])
    setShowKey(false)
  }, [open, llmConfig])

  const providers = form.providers ?? []
  const activeId = form.activeProviderId || providers[0]?.id || ''

  const patch = (p: Partial<LLMConfig>): void => setForm((f) => ({ ...f, ...p }))
  const patchDraft = (p: Partial<LLMProviderConfig>): void =>
    setDraft((d) => (d ? { ...d, ...p } : d))

  // ---------- 提供商：新增 / 编辑 / 切换 / 删除 ----------
  const openCreate = (): void => {
    setEditTargetId(null)
    setDraft({ id: '', name: '', preset: 'custom', endpoint: '', apiKey: '', model: '' })
    setIdError('')
    setModels([])
    setShowKey(false)
  }

  const openEdit = (p: LLMProviderConfig): void => {
    setEditTargetId(p.id)
    setDraft({ ...p })
    setIdError('')
    setModels([])
    setShowKey(false)
  }

  const applyPreset = (presetId: string): void => {
    const preset = PROVIDER_PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    const base = preset.id === 'custom' ? 'custom' : preset.id
    patchDraft({
      preset: preset.id,
      id: nextProviderId(
        base,
        providers.map((p) => p.id)
      ),
      name: preset.id === 'custom' ? '' : preset.name,
      endpoint: preset.endpoint
    })
    setIdError('')
  }

  const onDraftIdChange = (v: string): void => {
    patchDraft({ id: v })
    const dup = v.trim() !== '' && isProviderIdTaken(v, providers.map((p) => p.id), editTargetId)
    setIdError(dup ? DUPLICATE_ID_MSG : '')
  }

  const selectActive = (id: string): void => {
    if (id === activeId) return
    setForm((f) => withActiveSynced({ ...f, activeProviderId: id }))
  }

  const removeProvider = (id: string): void => {
    setConfirmDeleteId(null)
    setForm((f) => {
      const list = (f.providers ?? []).filter((p) => p.id !== id)
      const nextActive = f.activeProviderId === id ? list[0]?.id ?? '' : f.activeProviderId
      return withActiveSynced({ ...f, providers: list, activeProviderId: nextActive })
    })
    if (editTargetId === id) resetEditor()
    toastMsg('已删除提供商', 'info')
  }

  /**
   * 把当前编辑器里的草稿合并进配置（不直接 setState，保证「保存设置」时也能同步落库）。
   * 返回 null 表示校验失败，调用方应中止后续操作。
   */
  const withDraft = (f: LLMConfig): LLMConfig | null => {
    if (!draft) return f
    const id = draft.id.trim()
    const list = f.providers ?? []
    if (!id) {
      setIdError('请填写供应商 ID')
      toastMsg('请填写供应商 ID', 'error')
      return null
    }
    if (isProviderIdTaken(id, list.map((p) => p.id), editTargetId)) {
      setIdError(DUPLICATE_ID_MSG)
      toastMsg(`供应商 ID「${id}」已存在，请确保供应商 ID 唯一`, 'error')
      return null
    }
    const entry: LLMProviderConfig = {
      id,
      name: draft.name.trim() || id,
      preset: draft.preset || 'custom',
      endpoint: draft.endpoint.trim(),
      apiKey: draft.apiKey,
      model: draft.model.trim()
    }
    const nextList = editTargetId
      ? list.map((p) => (p.id === editTargetId ? entry : p))
      : [...list, entry]
    // 编辑生效项时 active 指针跟着 ID 走；新增则直接切到新提供商，省得再点一次圆点
    const nextActive = editTargetId
      ? f.activeProviderId === editTargetId
        ? entry.id
        : f.activeProviderId
      : entry.id
    return withActiveSynced({ ...f, providers: nextList, activeProviderId: nextActive })
  }

  const commitDraft = (): void => {
    const merged = withDraft(form)
    if (!merged) return
    setForm(merged)
    toastMsg(
      editTargetId
        ? `已保存提供商「${draft?.name.trim() || draft?.id}」`
        : `已添加并切换到「${draft?.name.trim() || draft?.id}」`,
      'success'
    )
    resetEditor()
  }

  /** 测试 / 刷新模型针对「草稿」这套配置，不依赖是否已保存 */
  const draftAsConfig = (d: LLMProviderConfig): LLMConfig => ({
    ...form,
    provider: 'openai-compatible',
    endpoint: d.endpoint,
    apiKey: d.apiKey,
    model: d.model
  })

  const refreshModels = async (target: LLMProviderConfig): Promise<void> => {
    if (!target.endpoint) {
      toastMsg('请先填写 API Endpoint', 'error')
      return
    }
    setLoadingModels(true)
    try {
      const list = await api.listModels(draftAsConfig(target))
      setModels(list)
      if (list.length > 0) {
        patchDraft({ model: list[0].id })
        toastMsg(`获取到 ${list.length} 个模型`, 'success')
      } else {
        toastMsg('未获取到模型，可手动输入', 'info')
      }
    } catch (e) {
      toastMsg(`无法获取模型列表：${e instanceof Error ? e.message : String(e)}`, 'error')
    } finally {
      setLoadingModels(false)
    }
  }

  const testConnection = async (target: LLMProviderConfig): Promise<void> => {
    if (!target.endpoint) {
      toastMsg('请先填写 API Endpoint', 'error')
      return
    }
    if (!target.model) {
      toastMsg('请先填写模型名称', 'error')
      return
    }
    setTesting(true)
    try {
      const list = await api.listModels(draftAsConfig(target))
      if (list.some((m) => m.id === target.model)) {
        toastMsg(`连接成功：模型 ${target.model} 可用`, 'success')
      } else if (list.length > 0) {
        toastMsg(`接口连通，返回 ${list.length} 个模型；未包含 ${target.model}，请确认模型名`, 'info')
      } else {
        toastMsg('接口有响应，但未返回模型列表（可能未实现 /models 接口）', 'info')
      }
    } catch (e) {
      toastMsg(`连接失败：${e instanceof Error ? e.message : String(e)}`, 'error')
    } finally {
      setTesting(false)
    }
  }

  const save = async (): Promise<void> => {
    const merged = withDraft({ ...form, temperature: clampTemp(form.temperature) })
    if (!merged) return
    // 兜底校验：任何一条 ID 为空 / 重复都不允许落库
    const ids = merged.providers.map((p) => p.id)
    if (ids.some((x) => !x.trim())) {
      toastMsg('供应商 ID 不能为空', 'error')
      return
    }
    const dup = ids.find(
      (x, i) => ids.findIndex((y) => y.trim().toLowerCase() === x.trim().toLowerCase()) !== i
    )
    if (dup) {
      toastMsg(`供应商 ID「${dup}」重复，请确保供应商 ID 唯一`, 'error')
      return
    }
    try {
      await api.setLlmConfig(merged)
      useApp.setState({ llmConfig: merged })
      resetEditor()
      setOpen(false)
      toastMsg('设置已保存', 'success')
    } catch (e) {
      toastMsg(`保存失败：${e instanceof Error ? e.message : String(e)}`, 'error')
    }
  }

  const num = (v: number): number => (Number.isFinite(v) ? v : 0)

  const advancedSummary = `Batch ${form.batchSize} · 并发 ${form.concurrency} · 间隔 ${form.requestInterval}ms · 重试 ${form.maxRetries} · 超时 ${form.timeout}ms`

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title="设置"
      width="max-w-3xl"
      footer={
        <>
          <Button onClick={() => setOpen(false)}>取消</Button>
          <Button variant="primary" onClick={() => void save()}>
            保存
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {/* ① AI 提供商 —— 核心区：可保存多个，点圆点切换 */}
        <SectionCard
          title="AI 提供商"
          subtitle="支持同时添加多个提供商，请确保供应商 ID 唯一。"
          action={
            <Button size="sm" variant="soft" disabled={draft !== null} onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              添加提供商
            </Button>
          }
        >
          <div className="flex flex-col gap-2.5">
            {providers.length === 0 && draft === null ? (
              <div className="rounded-card border border-dashed border-line-3 px-4 py-6 text-center text-sm text-muted">
                还没有添加提供商，点右上角「添加提供商」开始配置。
              </div>
            ) : null}

            {providers.map((p) => {
              const active = p.id === activeId
              return (
                <div
                  key={p.id}
                  className={`flex min-w-0 items-center gap-3 rounded-card border px-3 py-2.5 transition-colors ${
                    active ? 'border-primary-line bg-primary-soft' : 'border-line bg-surface'
                  }`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={`使用提供商 ${p.name || p.id}`}
                    onClick={() => selectActive(p.id)}
                    className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-colors ${
                      active
                        ? 'border-primary bg-primary text-primary-fg'
                        : 'border-line-3 text-transparent hover:border-accent'
                    }`}
                  >
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate-1 text-sm font-semibold text-ink">{p.name || p.id}</span>
                      <CodeChip>{p.id}</CodeChip>
                      {active ? (
                        <Badge className="shrink-0 bg-primary-soft text-primary">使用中</Badge>
                      ) : null}
                    </div>
                    <div className="mt-0.5 truncate-1 text-xs text-muted">
                      {p.endpoint || '未填写 API Endpoint'} · {p.model || '未选择模型'}
                    </div>
                  </div>

                  {confirmDeleteId === p.id ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-xs text-muted">确认删除？</span>
                      <Button size="sm" variant="danger" onClick={() => removeProvider(p.id)}>
                        删除
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                        取消
                      </Button>
                    </div>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1">
                      <Button size="sm" variant="ghost" disabled={draft !== null} onClick={() => openEdit(p)}>
                        编辑
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={draft !== null}
                        onClick={() => setConfirmDeleteId(p.id)}
                      >
                        删除
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}

            {draft ? (
              <div className="rounded-card border border-primary-line bg-surface p-3.5">
                <div className="mb-3 flex min-w-0 items-center gap-2">
                  <span className="shrink-0 text-sm font-semibold text-ink">
                    {editTargetId ? '编辑提供商' : '添加提供商'}
                  </span>
                  <span className="min-w-0 flex-1" />
                  {editTargetId ? <CodeChip>{editTargetId}</CodeChip> : null}
                </div>

                {!editTargetId ? (
                  <div className="mb-3.5">
                    <div className="mb-1.5 text-xs font-semibold text-muted-2">预设模板</div>
                    <div className="flex flex-wrap gap-1.5">
                      {PROVIDER_PRESETS.map((preset) => (
                        <Button
                          key={preset.id}
                          size="sm"
                          variant={draft.preset === preset.id && draft.id !== '' ? 'primary' : 'soft'}
                          onClick={() => applyPreset(preset.id)}
                        >
                          {preset.name}
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
                  <Field label="供应商 ID">
                    <Input
                      value={draft.id}
                      onChange={(e) => onDraftIdChange(e.target.value)}
                      placeholder="例如 siliconflow"
                    />
                    {idError ? (
                      <span className="mt-1 block text-2xs font-medium text-danger">{idError}</span>
                    ) : null}
                  </Field>

                  <Field label="名称">
                    <Input
                      value={draft.name}
                      onChange={(e) => patchDraft({ name: e.target.value })}
                      placeholder="给这个提供商起个名字"
                    />
                  </Field>

                  <Field
                    label="API Endpoint"
                    tooltip="兼容 OpenAI 协议的接口地址，通常以 /v1 结尾，例如 https://api.example.com/v1。"
                    className="col-span-2"
                  >
                    <Input
                      value={draft.endpoint}
                      onChange={(e) => patchDraft({ endpoint: e.target.value })}
                      placeholder="https://api.example.com/v1"
                    />
                  </Field>

                  <Field
                    label="API Key"
                    tooltip="使用系统安全存储（safeStorage）加密后入库，不会写进日志或文件。"
                    className="col-span-2"
                  >
                    <div className="flex h-[30px] items-stretch overflow-hidden rounded-input border border-line-2 bg-surface transition-colors focus-within:border-accent">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={draft.apiKey}
                        onChange={(e) => patchDraft({ apiKey: e.target.value })}
                        placeholder="sk-..."
                        className="min-w-0 flex-1 bg-transparent px-2.5 text-sm text-ink outline-none"
                      />
                      <button
                        type="button"
                        title={showKey ? '隐藏' : '显示'}
                        aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                        onClick={() => setShowKey(!showKey)}
                        className="flex w-8 shrink-0 items-center justify-center border-l border-line text-[color:var(--tsm-toggle-icon)] transition-colors hover:bg-hover"
                      >
                        {showKey ? (
                          <VisibleStateIcon className="h-4 w-4" />
                        ) : (
                          <HiddenStateIcon className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </Field>

                  <Field
                    label="模型"
                    tooltip="点右侧「刷新」从接口拉取可用模型列表；也可以直接手填模型名。"
                    className="col-span-2"
                  >
                    <div className="flex h-[30px] items-stretch overflow-hidden rounded-input border border-line-2 bg-surface transition-colors focus-within:border-accent">
                      <input
                        list="llm-model-list"
                        value={draft.model}
                        onChange={(e) => patchDraft({ model: e.target.value })}
                        placeholder="选择或输入模型名称"
                        className="min-w-0 flex-1 bg-transparent px-2.5 text-sm text-ink outline-none"
                      />
                      <button
                        type="button"
                        title="刷新模型列表"
                        aria-label="刷新模型列表"
                        disabled={loadingModels}
                        onClick={() => void refreshModels(draft)}
                        className="flex w-8 shrink-0 items-center justify-center border-l border-line text-[color:var(--tsm-toggle-icon)] transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {loadingModels ? (
                          <Spinner className="h-3.5 w-3.5" />
                        ) : (
                          <RefreshIcon className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <datalist id="llm-model-list">
                      {models.map((m) => (
                        <option key={m.id} value={m.id} />
                      ))}
                    </datalist>
                    {models.length > 0 ? (
                      <div className="mt-2 max-h-32 space-y-0.5 overflow-y-auto">
                        {models.map((m) => (
                          <label
                            key={m.id}
                            className="flex cursor-pointer items-center gap-2 rounded-input px-1.5 py-1 text-xs text-ink-3 transition-colors hover:bg-hover"
                          >
                            <Checkbox
                              checked={draft.model === m.id}
                              onChange={() => patchDraft({ model: m.id })}
                            />
                            <span className="truncate-1">{m.id}</span>
                          </label>
                        ))}
                      </div>
                    ) : null}
                  </Field>
                </div>

                <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-line pt-3">
                  <Button
                    size="sm"
                    variant="soft"
                    disabled={testing}
                    onClick={() => void testConnection(draft)}
                  >
                    {testing ? (
                      <Spinner className="h-3.5 w-3.5" />
                    ) : (
                      <Zap className="h-3.5 w-3.5" strokeWidth={2} />
                    )}
                    {testing ? '测试中…' : '测试连接'}
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="ghost" onClick={resetEditor}>
                      取消
                    </Button>
                    <Button size="sm" variant="primary" onClick={commitDraft}>
                      保存提供商
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </SectionCard>

        {/* ② 翻译偏好 —— 常用区 */}
        <SectionCard title="翻译偏好" subtitle="每次翻译都会用到">
          <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
            <Field label="目标语言" tooltip="翻译到的语言。导入、翻译、导出统一使用这一项。">
              <Select value={form.targetLanguage} onChange={(v) => patch({ targetLanguage: v })}>
                {TARGET_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Temperature"
              tooltip="采样随机性：越低越稳定保守，越高越发散。取值范围 0 – 2（部分服务商上限更低）；翻译任务建议 0.2 – 0.7。"
            >
              <div className="flex h-[30px] items-center">
                <Slider
                  value={form.temperature}
                  min={TEMP_MIN}
                  max={TEMP_MAX}
                  step={TEMP_STEP}
                  onChange={(v) => patch({ temperature: v })}
                  format={formatTemp}
                  className="w-full"
                />
              </div>
            </Field>
          </div>
        </SectionCard>

        {/* ③ 高级设置 —— 默认收起，收起时在右侧显示当前值摘要 */}
        <Collapsible title="高级设置" subtitle="批量 / 并发 / 限速 / 超时" summary={advancedSummary}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
            <Field label="Batch Size" tooltip="每次请求打包的条目数。过大容易触发模型输出截断。">
              <Input
                type="number"
                min="1"
                value={form.batchSize}
                onChange={(e) => patch({ batchSize: num(parseInt(e.target.value, 10)) })}
              />
            </Field>
            <Field label="并发数" tooltip="同时进行的请求数。过高可能被服务端限流（429）。">
              <Input
                type="number"
                min="1"
                value={form.concurrency}
                onChange={(e) => patch({ concurrency: num(parseInt(e.target.value, 10)) })}
              />
            </Field>
            <Field label="请求间隔（毫秒）" tooltip="相邻两次请求的最小间隔，用于主动限速。">
              <Input
                type="number"
                min="0"
                value={form.requestInterval}
                onChange={(e) => patch({ requestInterval: num(parseInt(e.target.value, 10)) })}
              />
            </Field>
            <Field label="最大重试次数" tooltip="单条请求失败后的重试次数；重试仍失败才计入「失败」。">
              <Input
                type="number"
                min="0"
                value={form.maxRetries}
                onChange={(e) => patch({ maxRetries: num(parseInt(e.target.value, 10)) })}
              />
            </Field>
            <Field label="超时（毫秒）" tooltip="单次请求的超时时间。批量翻译建议不低于 30000。">
              <Input
                type="number"
                min="1000"
                value={form.timeout}
                onChange={(e) => patch({ timeout: num(parseInt(e.target.value, 1000)) })}
              />
            </Field>
          </div>
        </Collapsible>

        {/* ④ 外观 —— 不属于翻译配置，单独一小块；逻辑与原来完全一致 */}
        <SectionCard title="外观" subtitle="立即生效">
          <div className="flex items-center gap-3">
            <SegmentedControl
              value={theme}
              onChange={setTheme}
              showLabels
              options={[
                { value: 'light', label: '亮色', icon: <Sun className="h-3.5 w-3.5" strokeWidth={1.7} /> },
                { value: 'dark', label: '暗色', icon: <Moon className="h-3.5 w-3.5" strokeWidth={1.7} /> },
                {
                  value: 'system',
                  label: '跟随系统',
                  icon: <Monitor className="h-3.5 w-3.5" strokeWidth={1.7} />
                }
              ]}
            />
            <Tooltip content="主题写入 settings.theme，与侧边栏底部的主题切换共用同一份配置。" />
          </div>
        </SectionCard>

        {/* ⑤ 更新与配置 —— 需求 11（检查更新）+ 需求 4、5（导出 / 导入配置）*/}
        <SectionCard title="更新与配置" subtitle="检查新版本，或备份 / 恢复你的配置">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" variant="soft" disabled={checkingUpdate} onClick={() => void checkUpdateNow()}>
              {checkingUpdate ? <Spinner className="h-3.5 w-3.5" /> : <RefreshIcon className="h-3.5 w-3.5" />}
              {checkingUpdate ? '检查中…' : '检查更新'}
            </Button>
            <Button size="sm" variant="soft" disabled={configBusy} onClick={() => void doExportConfig()}>
              <Download className="h-3.5 w-3.5" strokeWidth={2} />
              导出配置
            </Button>
            <Button size="sm" variant="soft" disabled={configBusy} onClick={() => void doImportConfig()}>
              <Upload className="h-3.5 w-3.5" strokeWidth={2} />
              导入配置
            </Button>
            <Tooltip content="配置包含：设置（含本机加密的 API Key）、术语表、翻译记忆；不含项目与翻译条目。导入前会自动备份当前配置。" />
          </div>
        </SectionCard>
      </div>
    </Modal>
  )
}
