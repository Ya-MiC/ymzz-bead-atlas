import { PROJECT_SCHEMA_VERSION, type BeadProject } from './types.ts'
import { validateProject, type ValidationResult } from './validate.ts'

/** 把任何版本的專案 JSON 遷移到目前版本。目前只有 v1；未來版本（較新軟體寫出）一律拒絕，不猜。 */
export function migrateProject(raw: unknown): ValidationResult<BeadProject> {
  if (typeof raw !== 'object' || raw === null) return { ok: false, issues: [{ path: '', message: 'must be an object' }] }
  const version = (raw as { schemaVersion?: unknown }).schemaVersion
  if (typeof version === 'number' && version > PROJECT_SCHEMA_VERSION)
    return {
      ok: false,
      issues: [{ path: '/schemaVersion', message: `project was written by a newer version (schema ${version}); please update the app` }],
    }
  return validateProject(raw)
}

/** 穩定序列化：固定縮排，結尾換行。 */
export function serializeProject(project: BeadProject): string {
  const checked = validateProject(project)
  if (!checked.ok) throw new Error(`invalid project: ${checked.issues.map((i) => `${i.path} ${i.message}`).join('; ')}`)
  return JSON.stringify(project, null, 2) + '\n'
}

export function parseProject(text: string): ValidationResult<BeadProject> {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    return { ok: false, issues: [{ path: '', message: `not valid JSON: ${error instanceof Error ? error.message : String(error)}` }] }
  }
  return migrateProject(raw)
}
