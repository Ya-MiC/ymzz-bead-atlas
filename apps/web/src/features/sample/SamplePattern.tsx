import { useEffect, useMemo, useState } from 'react'
import { generateSample } from './samplePattern.ts'
import { PatternCanvas } from '../../editor/PatternCanvas.tsx'
import { staticSource } from '../../editor/source.ts'

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; result: Awaited<ReturnType<typeof generateSample>> }

export function SamplePattern() {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setState({ status: 'loading' })
    generateSample(controller.signal)
      .then((result) => setState({ status: 'ready', result }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
      })
    return () => controller.abort()
  }, [attempt])

  if (state.status === 'loading') return <p className="state" role="status">正在本机计算示例图纸…</p>
  if (state.status === 'error')
    return (
      <div className="state state-error" role="alert">
        <p>示例图纸没有生成：{state.message}</p>
        <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
          重试
        </button>
      </div>
    )

  return <SampleView result={state.result} />
}

function SampleView({ result }: { result: Awaited<ReturnType<typeof generateSample>> }) {
  const source = useMemo(() => staticSource(result.width, result.height, result.cells, result.hex), [result])
  return (
    <div className="sample">
      <figure className="sample-figure">
        <div className="pattern-scroll">
        <PatternCanvas
          source={source}
          cell={16}
          label={`示例图纸：${result.width}×${result.height} 格，${result.metrics.usedColors} 种 MARD 色号`}
        />
        </div>
        <figcaption className="caption">
          示例图：程序绘制的小花，{result.width}×{result.height} 格，MARD 色卡，最多 6 色。屏幕颜色是参考值，与实物豆会有差异。
        </figcaption>
      </figure>
      <div className="sample-side">
        <dl className="metrics">
          <div>
            <dt>用豆</dt>
            <dd className="num">{result.metrics.totalBeads}</dd>
          </div>
          <div>
            <dt>空格</dt>
            <dd className="num">{result.metrics.emptyCells}</dd>
          </div>
          <div>
            <dt>色号</dt>
            <dd className="num">{result.metrics.usedColors}</dd>
          </div>
        </dl>
        <table className="materials">
          <caption className="caption">材料表（MARD）</caption>
          <thead>
            <tr>
              <th scope="col">色号</th>
              <th scope="col">参考色</th>
              <th scope="col" className="num">
                颗数
              </th>
            </tr>
          </thead>
          <tbody>
            {result.materials.map((m) => (
              <tr key={`${m.paletteId}:${m.code}`}>
                <td className="code">{m.code}</td>
                <td>
                  <span className="swatch" style={{ background: m.referenceHex }} aria-hidden="true" />
                  <span className="code">{m.referenceHex}</span>
                </td>
                <td className="num">{m.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="caption">
          引擎：{result.engine.name} {result.engine.version}，在你的浏览器里运行，不需要安装 DSH 或 Python。
        </p>
      </div>
    </div>
  )
}
