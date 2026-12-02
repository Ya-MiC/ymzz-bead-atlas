# Bundled runtimes (packaged app only)

The packaged app (Windows installer / portable zip, Linux portable folder) bundles unmodified official
builds of the following programs. Their own license files are inside their folders and are not changed.

| Component | Folder | License | Source |
|---|---|---|---|
| Node.js | `node/` | MIT, plus the licenses listed in `node/LICENSE` | https://nodejs.org/ (sha256 pinned in `MANIFEST.json`) |
| DeepSeek Harness `@deepseek-ai/dsh` and its dependencies | `app/dsh-runtime/` | MIT (DeepSeek); each dependency's license is in its `node_modules/<name>/` folder | https://www.npmjs.com/package/@deepseek-ai/dsh |
| pnpm | `app/dsh-runtime/node_modules/pnpm` | MIT | https://www.npmjs.com/package/pnpm (DSH runs it to add plugins) |
| Python embeddable distribution (Windows only) | `python/` | Python Software Foundation License (`python/LICENSE.txt`) | https://www.python.org/ (sha256 pinned in `MANIFEST.json`) |
| Pillow (Windows only) | `python/Lib/site-packages/` | MIT-CMU (HPND); text in `pillow-*.dist-info/` | https://pypi.org/project/Pillow/ (hash-pinned wheel) |

"DeepSeek" is a trademark of its owner. This app is not made, endorsed or sponsored by DeepSeek;
it only installs the publicly released DeepSeek Harness and adds the Beads, Yours plugin to it.
