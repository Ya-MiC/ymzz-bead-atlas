/**
 * SVG 小教程。只写查证过的事实（见 docs/SVG_INPUT.md）；本程序不会替你执行任何模型，也不会上传图片。
 */
export function SvgGuide() {
  return (
    <details className="guide" data-testid="svg-guide">
      <summary>想要更清晰的边缘？先把图片转成 SVG（可选）</summary>
      <div className="guide-body">
        <p>
          SVG 是矢量图，放多大都不糊；本程序会在本机把它画成 2048 像素的图再裁切。照片也可以直接上传，不一定要转 SVG。
        </p>
        <ol>
          <li>
            <strong>百度 Unlimited-SVG</strong>（2026-12-01 开源，MIT）：把图片重画成可编辑的 SVG。总参数约 3B，每个词元只激活约 0.5B，所以宣传里叫“0.5B”。
            本地运行需要 x86-64 Linux、NVIDIA 显卡（BF16，建议 16 GB 显存），权重约 6.7 GB，没有 CPU 版本；没有显卡的电脑跑不了。
            模型：<a href="https://huggingface.co/baidu/Unlimited-SVG" target="_blank" rel="noreferrer noopener">huggingface.co/baidu/Unlimited-SVG</a>；
            代码：<a href="https://github.com/baidu/Unlimited-SVG" target="_blank" rel="noreferrer noopener">github.com/baidu/Unlimited-SVG</a>。
          </li>
          <li>
            没有显卡：官网和 Hugging Face 上有在线演示，但<strong>图片会上传到第三方服务器</strong>，私密图片请不要用。
          </li>
          <li>
            轻量替代：<a href="https://github.com/visioncortex/vtracer" target="_blank" rel="noreferrer noopener">VTracer</a>（MIT，彩色图转 SVG，可在浏览器或命令行运行）。
          </li>
        </ol>
        <p className="caption">AI 生成的 SVG 可能缺细节或画错，转完请先看一眼再上传。</p>
      </div>
    </details>
  )
}
