# StarClash · 牛熊对战美术与网页协作版

**版权与使用**　StarClash 允许个人本地学习、修改和参与项目协作。商业使用及另行发布等用途请先查看[项目授权范围](LICENSE.md)。[MIT 许可](third-party-licenses/three.js.txt)仅适用于 Three.js。

请先完整解压到一个新目录。直接双击 StarClash.html 就能试玩，游戏使用模拟行情，不需要服务器账号。

## 从哪里开始

- 修改牛熊造型、动作与灯光，打开 ClashFilm/Alloy/Alloy.blend。推荐 Blender 4.5.17 LTS，工程有 240 帧，每秒 24 帧。可从第 55 帧看牛的肩甲，第 112 帧看交锋，第 173 帧看熊脸，第 236 帧看双方全身。未配置 Cycles GPU 时，可把渲染设备改为 CPU。
- 调整装甲形状和生成参数，查看 ClashFilm/src/alloy.py。ClashFilm/Eclipse/Eclipse.blend 是加装甲前的基础工程，请单独保留。
- 网页上的金属、光照、贴图和模型动画在 src/eclipseModels.js，地面、倒影和背景在 src/eclipseArena.js，镜头和动作编排在 src/eclipseFight.js。
- UI 样式在 src/index.html，交互在 src/main.js，模拟行情在 src/market.js，实时音效在 src/audio.js。
- ClashFilm/src/eclipse_attacks.py 和 eclipse_endings.py 在导出期间追加攻击与结算动作。网页缓存包含 712 帧，网页再把这些动作编排为每局 60 秒的战斗。
- 测试需要 BearStudio/V5/Final/Bear-V5.glb。它是旧版回归测试素材，当前游戏读取 assets/eclipse.bin。

## 修改网页

安装 Node.js 20 或更高版本，在解压后含 package.json 的目录打开终端。以下命令按顺序执行，首次安装依赖需要网络，锁文件使用 npmmirror。

    npm ci
    npm run build

构建会更新根目录的 StarClash.html 和 dist 目录。试玩请重新打开 StarClash.html。修改源文件后再构建一次。直接修改生成的 HTML 会在下一次构建时被覆盖。

## 把修改过的 Blender 模型带回网页

先保留一份原始压缩包。请用原目录中的 Alloy.blend 保存改动，保持工程文件名、骨架控制器命名、绑定和护甲所依赖的网格拓扑。导出器只适配本项目，重新拓扑或更换骨架也要同步调整导出脚本。只改网页无需重导。

在项目根目录执行下面的命令。若终端找不到 blender，请在 PowerShell 中把命令开头的 blender 替换为 & "你的 Blender 安装目录\blender.exe"。

    blender -b --factory-startup --disable-autoexec "ClashFilm/Alloy/Alloy.blend" --python-exit-code 1 -P "ClashFilm/src/alloy_check.py"
    blender -b --factory-startup --disable-autoexec "ClashFilm/Alloy/Alloy.blend" --python-exit-code 1 -P "ClashFilm/src/eclipse_web.py"
    npm run build

第一条检查关节与护甲，第二条覆盖 assets/eclipse.bin，第三条更新网页。请勿给导出命令添加 --preview，那只会生成 240 帧的临时文件。网页使用独立的实时着色器，Blender 节点灯光、材质和音轨不会全部自动同步。开场图是 assets/faceoff.webp，熊脸贴图是 assets/mantle.webp。

只在修改了装甲生成参数、需要从基础工程重新生成时使用下一条命令。它会直接覆盖 Alloy.blend，包括手动修改，请先另存一份副本。末尾的两个短横线需保留。

    blender -b --factory-startup --disable-autoexec "ClashFilm/Eclipse/Eclipse.blend" --python-exit-code 1 -P "ClashFilm/src/alloy.py" --

## 验收和交接

    node test.mjs
    npm test
    node armor-qa.mjs

第一条验证动作和行情。后两条还需要本机安装 Google Chrome 并支持 WebGL 2，分别验证整局和输出多角度截图。截图保存在 shots 目录。

建议分工修改，网页代码可以用 Git 合并，同一个 .blend 文件请一次只由一人编辑。交回时注明改了哪些文件和关键帧，保留相对目录。若只改了装甲参数，请同时交回 alloy.py 及新的 Alloy.blend。若改了脸部贴图或开场图，请同时带回相应素材。

包内包含两份音频和原始面部贴图，请保留各自的目录。没有打包服务器配置、密钥、node_modules、渲染帧序列及历史样片。构建和测试均在本地进行，不会发布到线上。
