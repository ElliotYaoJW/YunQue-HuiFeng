# 构建云阙 · 回锋

在仓库根目录执行以下命令。已用 Node.js 24 和 pnpm 11 测试，版本锁在 `pnpm-lock.yaml`。不需要全局安装游戏依赖。

```sh
cd game
pnpm install --frozen-lockfile --ignore-scripts --node-linker=hoisted
node node_modules/typescript/bin/tsc --noEmit
node test.cjs
node build.cjs
```

锁文件包含 esbuild 对应平台的可选二进制包。保留可选依赖即可在 Windows x64 上跳过安装脚本。上述方式直接调用项目本地工具，已在全新解压目录验证。默认构建生成单文件 HTML。命令 `node build.cjs ../preview.html` 可指定其他输出名。工程已带完整 GLB、音效、场景资产与步态数据，无需重建美术资产。

### 网站部署

[发布页](https://github.com/ElliotYaoJW/YunQue-HuiFeng/releases/tag/v1.0.0) 里的 **YunQue-HuiFeng-web.zip** 是可直接用于静态网站的文件集，包含 index.html、JS、图片、音效和模型。保持同一层目录，站点入口为 index.html。网站包请经 HTTP 或 HTTPS 访问。在 `game` 目录内，可使用支持 libwebp 和 libvorbis 的 FFmpeg 执行以下命令。

```sh
node build.cjs --web ../site
python -m http.server 8080 --bind 127.0.0.1 --directory ../site
```

在浏览器访问 [本机测试页](http://127.0.0.1:8080/)。另选目录打包时请使用空目录，以免旧的带哈希文件名的资源混入。模型 .bin 是应用自行解包的二进制流，请按 application/octet-stream 原样提供。普通静态服务即可，无需后端或跨站资源。支持 HTTP 压缩的站点建议给 HTML 和 JS 开启 gzip 或 Brotli。网页包将场景图片转为 WebP，音效转为 Ogg Vorbis。离线版保留原格式。两版的剑客 GLB 和玩法代码相同。

## 工程位置

| 文件 | 职责 |
| --- | --- |
| game/main.ts、hud.ts、guide.ts、library.ts | 键鼠、主菜单、引导、存档和 60 Hz 逻辑时钟 |
| game/combat.ts、core.ts、poses.ts | 招式表、碰撞、输入缓存、削甲、敌人决策以及近战剑路 |
| game/journey.ts、chronicle.ts、director.ts | 主线、分支、演出、检查点与结算 |
| game/hero.ts、gaze.ts、head-motion.ts、swing.ts | 角色绑定、注视和眨眼、鬓发与马尾的惯性、手臂和肩部跟随 |
| game/cornea.ts、complexion.ts、hair.ts | 眼表和睫毛、皮肤细纹与分区光泽、发束梳理方向与细发覆盖 |
| game/gait.ts、footing.ts、brake.ts、contact.ts、pivot.ts、footwork.ts、between.ts | 动捕步态、足底约束、收步与掉头、战斗步法和显示插值 |
| game/gallery.ts、shuttle.ts | 观物阁的多角度鉴赏、折返路线和动作逐帧预览 |
| game/beast.ts、opponents.ts | 负钟兽、石狮、灯妖、纸鸢和执炉将的网格、材质与动作 |
| game/city.ts、world.ts、locals.ts、swallow.ts、waterworks.ts | 城市分区、居民、纸鸢、机关与水面 |
| game/render.ts、film.ts、moment.ts、fx.ts、crescent.ts、audio.ts | 跟随相机、后期、破甲镜头、剑光、粒子和 Web Audio |
| game/score.ts、score-voices.ts、steps.ts | 手写旋律和声部、动态配乐调度、音色合成及靴子落地声 |
| game/pack-model.cjs、resources.ts | YQ15 模型传输格式。按数据分区选用无损坐标编码、法线预测、差分重排或原样保留，整体用 gzip 压缩。浏览器还原原始 GLB |
| hero/SwordMaiden.blend、game/hero.glb | 可编辑的角色模型、骨架与游戏网格。游戏动作由代码求解，包含左右后襟和侧摆、战斗表情、眼睑闭合与持剑手形态 |
| game/wardrobe.ts、motion-qa.ts、motion-transitions.ts、motion-turns.ts、motion-weight.ts | 手指与服饰的间距、脚掌支撑、走跑切换、急转和双手离剑测试 |
| city/prompts.md、hero/FaceSource.md | 环境贴图和面部纹理的制作记录 |


守兽、城镇和其他敌人以 Three.js 程序网格为源，从 TypeScript 构建。角色鉴赏与游戏共用模型。菜单背景使用古城插画。

### 可选的资产重建

在仓库根目录执行以下命令。第一条会重建角色源文件与 GLB，若手动修改过模型，请先复制工程。Blender 版本为 5.3，使用其自带的 Python 与 NumPy。

```sh
blender -b --factory-startup --python-exit-code 2 --python hero/build.py
blender -b --factory-startup --python-exit-code 2 --python hero/verify.py
python impact/forge.py
python impact/verify.py
```

音效合成脚本仅依赖标准库，验证脚本还用到 FFmpeg。重建的五个 WAV 放在 `impact` 中，替换 `game/audio` 下的同名文件后重新构建即可使用。

如需重新提取步态，在根目录建立 `motion` 目录，放入 35_01.bvh、35_17.bvh、09_03.bvh，在 game 下执行 `node bake-gait.cjs`。原始 BVH 不随包分发。

### 浏览器回归

附加测试使用 Playwright 1.62.1 和已安装的 Chrome。仅开发验证需要。在一次性测试副本中安装对应版本即可。为避免改动运行依赖，浏览器工具没有写入游戏依赖清单。先运行 `node build.cjs --test` 生成上一级目录的 trial.html。测试版有检查接口，请勿作为正式网页发布。

```sh
node release.cjs 云阙回锋-空楼闻钟.html
node web-qa.cjs ../site
node web-qa.cjs ../site --gzip
node layout.cjs
node operate.cjs
node tour.cjs
node tour.cjs west
node realtime.cjs
node fit-check.cjs
node detail-check.cjs review
node head-check.cjs
node codec-check.cjs hero.glb
node eye-check.cjs
node hem-check.cjs --full
node gait-view.cjs
node score-check.cjs ../suite.wav suite
node score-check.cjs ../mix.wav mix
node score-check.cjs ../control.wav control
node score-check.cjs ../stress.wav stress
node score-check.cjs ../steps.wav steps
node bench.cjs
node spikes.cjs
```

release.cjs 与 web-qa.cjs 验证正式构建。`--gzip` 只为本机测试服务器的 HTML 和 JS 开启传输压缩。音乐测试会单独构建音频模块，其余演示与测试按脚本入口加载正式页或 trial.html。浏览器测试会在 game 同级目录输出截图或统计文件。

`node realtime.cjs` 通过浏览器键盘自动走一遍侠行难度，正常运行需要几分钟。测试会读当前场景、目标位置和招式阶段，按照路线按键。操作间隔、浏览器焦点和机器负载可能影响结果。`node fit-check.cjs` 放大检查靴子、护手以及服饰摆动。

`node test.cjs motion-weight` 会在十种切换动作中改变输入时点，逐项报告脚下位移与鞋速突变，再在五档刷新率下复测 310 组急停。`hem-check.cjs --full` 使用带骨骼和形态键的实机网格，检查左右靴子和同侧衣摆。`eye-check.cjs` 检查闭眼遮挡、视线、定格、发丝切线和浏览器模型解包。

设置 FRAMES=720 可以复现性能采样长度。录制工具 `node capture.cjs` 和 `node highlights.cjs` 需要 FFmpeg，导出固定时间步画面与同一音频调度器的离线声音。前者由实际移动按键驱动，连续 22 秒，机位随进度变化。后者使用章节检查点换景，含一段额外的破甲后追击，可用于短片取景。两者都能追加 `--scout`，先生成取景样张。

近景短片用 `node portrait-film.cjs` 录制。动作对照用 `node compare-motion.cjs <上一版的测试页路径>` 录制，需要另行保留上一版用 `--test` 生成的网页。两版按同一套输入各演算 576 帧，用 30 帧每秒并排播放，速度减半，无声。两个脚本都需要 FFmpeg，录制由游戏的实际渲染器完成。演示视频按固定时钟生成，不能用来估算本机实时帧率。

`score-check.cjs` 默认生成双声道 48 kHz WAV。将环境变量 `AUDIO_RATE` 设为 44100 或 96000 可验证对应采样率。若要为组曲添加章节，在 game 目录运行以下命令。音乐测试会检查解码音源、峰值、左右声道和静音尾部。

```sh
ffmpeg -i ../suite.wav -f ffmetadata -i ../score/suite.chapters -map 0:a -map_metadata 1 -map_chapters 1 -af volume=3.4dB -c:a aac -b:a 256k -movflags +faststart ../suite.m4a
```


[游玩手册](PLAY.md) · [返回游戏首页](README.md)
