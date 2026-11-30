import { LocalVault } from '@ymzz/bead-local-vault'

let opening: Promise<LocalVault> | null = null

/** 整個分頁共用一個連線；開啟失敗下次重試。 */
export function getVault(): Promise<LocalVault> {
  if (!opening) {
    opening = LocalVault.open().catch((e: unknown) => {
      opening = null
      throw e
    })
  }
  return opening
}

/** 測試用 */
export function resetVaultForTests(): void {
  opening = null
}
