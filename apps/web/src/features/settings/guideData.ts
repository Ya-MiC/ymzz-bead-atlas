/**
 * 「向量化模型」面板裡的官方連結與可複製的指令。
 * 指令逐字取自各專案官方 README（2026-12-02 查證）；版本之後以官方為準，介面上也這樣寫了。
 */
export const LINKS = {
  baiduRepo: 'https://github.com/baidu/Unlimited-SVG',
  baiduHf: 'https://huggingface.co/baidu/Unlimited-SVG',
  baiduModelScope: 'https://modelscope.cn/models/baidu/Unlimited-SVG',
  vtracer: 'https://github.com/visioncortex/vtracer',
  potrace: 'https://potrace.sourceforge.net/',
  imagetracerjs: 'https://github.com/jankovicsandras/imagetracerjs',
} as const

export const CMD_BAIDU_INSTALL = `uv venv .venv-svg-vllm --python 3.12
uv pip install --python .venv-svg-vllm/bin/python \\
  vllm==0.33.0 torch==2.14.0 nvidia-cudnn-cu13==9.24.0.43 \\
  openai==3.60.0 pillow==13.0.0`

export const CMD_BAIDU_PATCH = `.venv-svg-vllm/bin/python - <<'PY'
import re
import sysconfig
from pathlib import Path

path = Path(sysconfig.get_path("purelib")) / "vllm/transformers_utils/processors/deepseek_ocr.py"
source = path.read_text()
for name, value in {"BASE_SIZE": 2048, "IMAGE_SIZE": 2048, "CROP_MODE": False}.items():
    source, count = re.subn(rf"^{name} = .+$", f"{name} = {value}", source, flags=re.M)
    if count != 1:
        raise RuntimeError(f"Cannot configure {name}")
temporary = path.with_suffix(".py.tmp")
temporary.write_text(source)
temporary.replace(path)
PY`

export const CMD_BAIDU_SERVE = `VLLM_CUDNN_LIB="$PWD/.venv-svg-vllm/lib/python3.12/site-packages/nvidia/cudnn/lib"
LD_LIBRARY_PATH="$VLLM_CUDNN_LIB\${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" \\
  CUDA_VISIBLE_DEVICES=0 VLLM_USE_V2_MODEL_RUNNER=0 TRITON_ALLOW_NON_CONSTEXPR_GLOBALS=1 \\
  .venv-svg-vllm/bin/vllm serve baidu/Unlimited-SVG \\
  --served-model-name Unlimited-SVG --trust-remote-code \\
  --no-enable-prefix-caching --mm-processor-cache-gb 0 \\
  --limit-mm-per-prompt '{"image":1}' --max-model-len 32768 --max-num-seqs 1 \\
  --gpu-memory-utilization 0.8 \\
  --compilation-config '{"cudagraph_mode":"FULL_DECODE_ONLY","cudagraph_capture_sizes":[1,2,4,8]}' \\
  --host 127.0.0.1 --port 10000`

export const CMD_VTRACER = `cargo install vtracer-cli
vtracer input.jpg output.svg`

export const CMD_POTRACE = `potrace input.pbm -s -o output.svg`

/** 描摹程式碼大小（KB，未壓縮；2026-12-02 建置量測 21.4 KB，gzip 約 6.3 KB；e2e 會檢查它在 Worker 裡、沒進主程式）。 */
export const TRACER_APPROX_KB = 21
