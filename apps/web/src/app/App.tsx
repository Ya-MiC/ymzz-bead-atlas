import { SamplePattern } from '../features/sample/SamplePattern.tsx'

const upcoming = [
  { title: '图纸编辑', body: '上传图片、裁切、调尺寸和色数，逐格修改，可以撤销。' },
  { title: '多品牌材料', body: '一件作品分成几个部件，每个部件选自己的品牌和珠径。' },
  { title: '本地作品库', body: '作品存在你的浏览器里，可以导出备份文件随时带走。' },
]

export function App() {
  return (
    <div className="page">
      <header className="site-header">
        <a className="brand" href="./">
          Beads, Yours
        </a>
        <span className="chip">0.1.1 开发版</span>
      </header>

      <main id="main">
        <section className="hero" aria-labelledby="hero-title">
          <h1 id="hero-title">把灵感拼成真的作品</h1>
          <p className="lead">从一张图片开始，得到能照着拼的图纸、清楚的材料表，作品留在你自己手里。</p>
          <a className="btn btn-primary" href="#sample">
            看示例图纸
          </a>
        </section>

        <section className="panel notice" aria-labelledby="status-title">
          <h2 id="status-title">现在能做什么</h2>
          <p>
            这是开发版。现在只能查看下方由程序生成的示例图纸；上传图片、编辑和保存还在开发中，完成并测试后才会开放。
          </p>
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

        <p className="privacy">图片默认只在你的设备上处理，不会上传到服务器。</p>
      </main>

      <footer className="site-footer">
        <span>Beads, Yours · 晏铭湛箴</span>
        <span>开源：MIT</span>
      </footer>
    </div>
  )
}
