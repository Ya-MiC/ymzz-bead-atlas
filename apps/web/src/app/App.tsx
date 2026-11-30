import { useCallback, useState } from 'react'
import { SamplePattern } from '../features/sample/SamplePattern.tsx'
import { CreatePanel, type CreateResult } from '../features/create/CreatePanel.tsx'
import { EditorView, type PaletteEntry } from '../features/editor/EditorView.tsx'
import { PatternEditor } from '../editor/editor.ts'
import { brandById } from '../engine/palettes.ts'

export interface Session {
  editor: PatternEditor
  palette: PaletteEntry[]
  brandId: string
  title: string
}

export function sessionFromResult({ file, result }: CreateResult): Session {
  const hex = new Map(result.palette.map((p) => [p.code, p.hex]))
  return {
    editor: new PatternEditor({ width: result.width, height: result.height, cells: result.cells, hex }),
    palette: result.palette,
    brandId: result.brandId,
    title: file.name.replace(/\.[^.]+$/, '') || '未命名作品',
  }
}

const upcoming = [
  { title: '裁切与预览', body: '上传后先裁切、对比不同尺寸和色数，再决定生成。' },
  { title: '多品牌材料', body: '一件作品分成几个部件，每个部件选自己的品牌和珠径。' },
  { title: '导出图纸', body: '导出 PNG 图纸、CSV 材料表，打印出来照着拼。' },
]

export function App() {
  const [session, setSession] = useState<Session | null>(null)
  const onCreated = useCallback((r: CreateResult) => setSession(sessionFromResult(r)), [])

  return (
    <div className="page">
      <header className="site-header">
        <a className="brand" href="./">
          Beads, Yours
        </a>
        <span className="chip">0.1.1 开发版</span>
      </header>

      <main id="main">
        {session ? (
          <section className="panel" aria-labelledby="editor-title">
            <div className="panel-head">
              <h2 id="editor-title">{session.title}</h2>
              <button type="button" className="btn" onClick={() => setSession(null)}>
                返回
              </button>
            </div>
            <EditorView editor={session.editor} palette={session.palette} brandLabel={brandById(session.brandId).name} />
          </section>
        ) : (
          <>
            <section className="hero" aria-labelledby="hero-title">
              <h1 id="hero-title">把灵感拼成真的作品</h1>
              <p className="lead">从一张图片开始，得到能照着拼的图纸、清楚的材料表，作品留在你自己手里。</p>
            </section>

            <section id="create" className="panel" aria-labelledby="create-title">
              <h2 id="create-title">从图片开始</h2>
              <CreatePanel onCreated={onCreated} />
            </section>

            <section id="sample" className="panel" aria-labelledby="sample-title">
              <h2 id="sample-title">示例图纸</h2>
              <SamplePattern />
            </section>

            <section className="upcoming" aria-labelledby="upcoming-title">
              <h2 id="upcoming-title">即将提供</h2>
              <ul className="cards">
                {upcoming.map((item) => (
                  <li key={item.title} className="card">
                    <h3>{item.title}</h3>
                    <p>{item.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        <p className="privacy">你的图片只在本浏览器里处理，本网站不会把图片发送到任何服务器。</p>
      </main>

      <footer className="site-footer">
        <span>Beads, Yours · 晏铭湛箴</span>
        <span>开源：MIT</span>
        <span className="caption">MARD、Hama、Perler、Artkal 等为各自权利人的商标，这里只用来标明色号相容，与这些品牌无关。色值是屏幕参考值。</span>
      </footer>
    </div>
  )
}
