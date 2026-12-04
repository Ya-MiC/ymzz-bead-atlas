import { describe, expect, it } from 'vitest'
import { appCmd, ASSETS, siteInstallUrl } from '../download/links.ts'

describe('download links: Releases exe/zip and the site /install.ps1 (SHA-256)', () => {
  it('keeps the packaged downloads on GitHub Releases (fixed file names)', () => {
    expect(ASSETS.setup).toBe('https://github.com/Ya-MiC/ymzz-bead-atlas/releases/latest/download/BeadAtlas-Setup-win-x64.exe')
    expect(ASSETS.zip).toBe('https://github.com/Ya-MiC/ymzz-bead-atlas/releases/latest/download/BeadAtlas-portable-win-x64.zip')
    expect(ASSETS.sums).toBe('https://github.com/Ya-MiC/ymzz-bead-atlas/releases/latest/download/SHA256SUMS')
  })
  it('points irm | iex at the install.ps1 next to the current page (Cloudflare Pages root)', () => {
    const c = appCmd('https://bead-atlas.pages.dev/download.html')
    expect(c.win).toBe('irm https://bead-atlas.pages.dev/install.ps1 | iex')
    expect(c.setup).toBe('& ([scriptblock]::Create((irm https://bead-atlas.pages.dev/install.ps1))) -Kind setup')
    expect(c.uninstall).toContain('-Uninstall')
    expect(c.verify).toContain('irm https://bead-atlas.pages.dev/install-scripts.sha256')
    expect(c.verify).toContain('Get-FileHash bead-install.ps1 -Algorithm SHA256')
  })
  it('works under the GitHub Pages sub-path too', () => {
    expect(siteInstallUrl('install.ps1', 'https://ya-mic.github.io/ymzz-bead-atlas/download.html')).toBe(
      'https://ya-mic.github.io/ymzz-bead-atlas/install.ps1',
    )
  })
  it('falls back to the raw GitHub file when the page has no http(s) address', () => {
    expect(siteInstallUrl('install.ps1', 'file:///C:/x/download.html')).toBe(
      'https://raw.githubusercontent.com/Ya-MiC/ymzz-bead-atlas/main/scripts/install/install-app.ps1',
    )
    expect(siteInstallUrl('install.ps1', 'not a url')).toMatch(/install-app\.ps1$/)
  })
})
