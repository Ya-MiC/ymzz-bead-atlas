import { useEffect, useRef } from 'react'

interface Props {
  width: number
  height: number
  cells: Array<string | null>
  hex: Map<string, string>
  /** 每格 CSS 像素 */
  cell?: number
  label: string
}

/** 用一張 Canvas 畫整張圖紙；不為每顆豆建立 DOM 節點（規格 §20 工程規則）。 */
export function PatternCanvas({ width, height, cells, hex, cell = 16, label }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
    canvas.width = width * cell * dpr
    canvas.height = height * cell * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width * cell, height * cell)
    // 顏色取自 tokens.css，暗色主題自動跟隨
    const css = getComputedStyle(canvas)
    const emptyA = css.getPropertyValue('--by-grid-empty-a').trim() || 'transparent'
    const emptyB = css.getPropertyValue('--by-grid-empty-b').trim() || 'transparent'
    const highlight = css.getPropertyValue('--by-bead-highlight').trim() || 'transparent'
    for (let i = 0; i < cells.length; i++) {
      const x = (i % width) * cell
      const y = Math.floor(i / width) * cell
      const code = cells[i]
      if (code == null) {
        // 空背景：淡棋盤格，不放豆
        ctx.fillStyle = (Math.floor(i / width) + (i % width)) % 2 ? emptyB : emptyA
        ctx.fillRect(x, y, cell, cell)
        continue
      }
      ctx.fillStyle = hex.get(code) ?? emptyB // 豆色是資料，不是 UI token
      ctx.beginPath()
      ctx.arc(x + cell / 2, y + cell / 2, cell * 0.44, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = highlight
      ctx.beginPath()
      ctx.arc(x + cell / 2, y + cell / 2, cell * 0.14, 0, Math.PI * 2)
      ctx.fill()
    }
  }, [width, height, cells, hex, cell])
  return (
    <canvas
      ref={ref}
      className="pattern-canvas"
      role="img"
      aria-label={label}
      style={{ width: width * cell, height: height * cell }}
    />
  )
}
