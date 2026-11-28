// Shared type definitions used by both the main process (Node backend)
// and the renderer (React frontend).

export type PackageType = 'mod' | 'shader' | 'resourcepack' | 'unknown'

export type EntryStatus =
  | 'pending'
  | 'translating'
  | 'ai_translated'
  | 'human_reviewed'
  | 'builtin'
  | 'skipped'
  | 'failed'
  | 'needs_review'

export type TaskStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'cancelled'
  | 'completed'
  | 'failed'

export interface TranslationIssue {
  type:
    | 'placeholder'
    | 'format_code'
    | 'json'
    | 'terminology'
    | 'quality'
    | 'empty'
    | 'duplicate_key'
    | 'missing'
  message: string
  severity: 'error' | 'warning'
}

export interface TranslationEntry {
  id: string
  projectId: string
  packageId: string
  key: string
  sourceText: string
  targetText: string
  originalTargetText: string
  status: EntryStatus
  selected: boolean
  note: string
  category: string
  filePath: string
  lineNumber: number
  placeholders: string[]
  issues: TranslationIssue[]
  qualityScore: number | null
  updatedAt: string
}

export interface PackageInfo {
  id: string
  projectId: string
  name: string
  type: PackageType
  sourcePath: string
  version: string
  modId: string
}

export interface Project {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface GlossaryEntry {
  id: string
  source: string
  target: string
  caseSensitive: boolean
  packageType: PackageType | 'all'
  note: string
}

export interface MemoryEntry {
  id: string
  sourceText: string
  targetText: string
  packageType: PackageType | 'all'
  targetCode?: string
  hitCount: number
  updatedAt: string
}

export interface HistoryEntry {
  id: string
  entryId: string
  version: number
  source: 'ai' | 'human' | 'ai_review' | 'builtin'
  value: string
  createdAt: string
}

export interface IssueRecord {
  id: string
  projectId: string
  entryId: string
  type: string
  message: string
  resolved: boolean
}

/**
 * 单个 AI 提供商的配置。
 * 可同时保存多个（providers[]），用 activeProviderId 指定当前生效的那一个。
 */
export interface LLMProviderConfig {
  /** 供应商 ID —— 本机唯一标识，可自定义，之后也能改 */
  id: string
  /** 显示名称 */
  name: string
  /** 来源预设 ID（只用于回显与再次套用，可自由填写） */
  preset: string
  endpoint: string
  apiKey: string
  model: string
}

export interface LLMConfig {
  /**
   * 兼容层：历史字段。后端保存时会强制它等于 activeProviderId 对应的配置，
   * 这样翻译 / 审校 / 工具条等既有调用方不用改。
   */
  provider: string
  endpoint: string
  apiKey: string
  model: string
  /** 全部已保存的提供商 */
  providers: LLMProviderConfig[]
  /** 当前生效的提供商 ID */
  activeProviderId: string
  temperature: number
  batchSize: number
  concurrency: number
  requestInterval: number
  maxRetries: number
  timeout: number
  targetLanguage: string
}

export interface LanguageOption {
  code: string
  name: string
}

// 支持的目标语言（可翻译到的语言）
export const TARGET_LANGUAGES: LanguageOption[] = [
  { code: 'zh_cn', name: '简体中文' },
  { code: 'zh_tw', name: '繁體中文' },
  { code: 'zh_hk', name: '繁體中文（香港）' },
  { code: 'ja_jp', name: '日本語' },
  { code: 'ko_kr', name: '한국어' },
  { code: 'en_us', name: 'English' },
  { code: 'fr_fr', name: 'Français' },
  { code: 'de_de', name: 'Deutsch' },
  { code: 'ru_ru', name: 'Русский' },
  { code: 'es_es', name: 'Español' },
  { code: 'pt_br', name: 'Português (Brasil)' },
  { code: 'it_it', name: 'Italiano' }
]

export function targetLanguageName(code: string): string {
  return TARGET_LANGUAGES.find((l) => l.code === code)?.name ?? '简体中文'
}

export interface TaskInfo {
  id: string
  projectId: string
  type: string
  status: TaskStatus
  progress: number
  total: number
  done: number
  failed: number
  error: string
  createdAt: string
  updatedAt: string
}

export interface ModelInfo {
  id: string
  name: string
}

export interface LogLine {
  ts: string
  level: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR'
  message: string
}

export type ThemePref = 'light' | 'dark' | 'system'

export interface AppSettings {
  theme: ThemePref
}

export interface ImportResult {
  projectId: string
  packages: PackageInfo[]
  entries: TranslationEntry[]
  stats: {
    packageCount: number
    entryCount: number
    builtinCount: number
    languageFiles: string[]
    packageTypes: Partial<Record<PackageType, number>>
  }
}

export interface ExportOptions {
  kind: 'resourcepack' | 'jar'
  targetLang: string
  skipBuiltin: boolean
}

export interface ExportResult {
  ok: boolean
  outputPath?: string
  error?: string
  issueCount?: number
}

export interface TranslateProgress {
  taskId: string
  status: TaskStatus
  progress: number
  total: number
  done: number
  failed: number
}

// Generic IPC response envelope
export interface IpcResult<T> {
  ok: boolean
  data?: T
  error?: string
}

export const APP_NAME = 'Translator MC'
export const DEFAULT_LLM_CONFIG: LLMConfig = {
  provider: 'openai-compatible',
  endpoint: '',
  apiKey: '',
  model: '',
  providers: [],
  activeProviderId: '',
  temperature: 0.7,
  batchSize: 40,
  concurrency: 2,
  requestInterval: 4000,
  maxRetries: 3,
  timeout: 60000,
  targetLanguage: 'zh_cn'
}

// Well-known provider presets
export interface ProviderPreset {
  id: string
  name: string
  endpoint: string
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  { id: 'siliconflow', name: '硅基流动', endpoint: 'https://api.siliconflow.cn/v1' },
  { id: 'chatgpt', name: 'ChatGPT', endpoint: 'https://api.openai.com/v1' },
  {
    id: 'gemini',
    name: 'Gemini',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai'
  },
  { id: 'openrouter', name: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1' },
  { id: 'deepseek', name: 'DeepSeek', endpoint: 'https://api.deepseek.com/v1' },
  { id: 'zhipu', name: '智谱 GLM', endpoint: 'https://open.bigmodel.cn/api/paas/v4' },
  { id: 'moonshot', name: 'Moonshot (Kimi)', endpoint: 'https://api.moonshot.cn/v1' },
  { id: 'ollama', name: 'Ollama', endpoint: 'http://localhost:11434/v1' },
  { id: 'lmstudio', name: 'LM Studio', endpoint: 'http://localhost:1234/v1' },
  { id: 'custom', name: '自定义 Endpoint', endpoint: '' }
]

/** 供应商 ID 是否已被占用（大小写不敏感，忽略首尾空白） */
export function isProviderIdTaken(id: string, existing: string[], excludeId?: string | null): boolean {
  const v = id.trim().toLowerCase()
  if (!v) return false
  return existing.some((x) => x.trim().toLowerCase() === v && x !== excludeId)
}

/** 生成不与 existing 冲突的供应商 ID：base、base-2、base-3…（用于预设自动填充） */
export function nextProviderId(base: string, existing: string[]): string {
  const root = base.trim() || 'provider'
  if (!isProviderIdTaken(root, existing)) return root
  let n = 2
  while (isProviderIdTaken(`${root}-${n}`, existing)) n++
  return `${root}-${n}`
}
