# 取景室 · Qujing Studio

取景室是一款图片抠图和相机机位编辑工具。导入一张照片，圈选主体并修整边缘，再调整相机的偏航和俯仰。你可以保存透明 PNG、导出带参考图和机位参数的 JSON 配方，也可以接入支持参考图的生图服务，生成指定机位的新视角照片。

## 下载与安装

打开仓库的 **Releases**，在 `v1.0.0` 的附件中下载 `QujingStudio-Setup-1.0.0-x64.exe`。在 64 位 Windows 上运行安装包，再从开始菜单打开「取景室」。此版本已在 Windows 11 x64 上验证。安装包未做 Windows 代码签名，可用同页的 `.sha256` 文件核对下载结果。

桌面版内置 SlimSAM，抠图、机位调整和文件保存均可离线完成。生成新视角照片时，需要配置自己的生图服务，应用会在提交生成时发送裁剪后的参考图和请求参数。

## 使用与开发文档

- [用户使用说明](docs/用户使用说明.md)
- [开发构建与发布](docs/开发构建与发布.md)
- [桌面架构与安全](docs/桌面架构与安全.md)
- [审计与实施计划](docs/审计与实施计划.md)
- [测试报告](docs/测试报告.md)

## Web 版

本地图片抠图和相机机位编辑器。Windows 下双击 `启动取景室.cmd` 即可打开。也可运行 `npm start`，然后访问 [本地工作台](http://127.0.0.1:4173/)。需要 Node.js 20 或更新版本，无需安装项目依赖。

1. 导入、拖入或粘贴图片。大致圈住一个物品，松开后由 SlimSAM 根据圈内外的提示点找出主体遮罩。已有透明背景的图片可选择「使用整张图片」。工作图最长边为 3600 像素。
2. 在棋盘格上查看抠图。用擦除与恢复笔刷补边，调节羽化。可用 `Ctrl+Z` 或右上角按钮撤销笔刷。放大后用画布下方的手形按钮平移。
3. 拖动机位标记或从右侧设置角度。偏航控制相机绕到主体左侧、右侧或后侧，俯仰控制相机升高或降低。参考图保持固定，原拍摄视角为零点。
4. 配置支持参考图的生图接口后，点击「生成新视角照片」，每次提交一个目标机位。也可以导出含中英提示词、角度、相机位姿矩阵、画幅和透明参考 PNG 的 JSON。生成模型根据可见结构推断参考图中被遮挡的表面。

首次识别需要从 jsDelivr 和 Hugging Face 下载推理程序与模型。图片及遮罩在浏览器内处理。模型不可用或找不到合适主体时，会尝试本地颜色与边缘分割。[Transformers.js](https://github.com/huggingface/transformers.js) · [SlimSAM 权重](https://huggingface.co/Xenova/slimsam-77-uniform)

## 连接已部署的生图接口

在「API 设置」填入 HTTP(S) POST 地址以及可选的 Bearer 令牌。默认以 `application/json` 发送完整导出内容。若接口字段不同，可配置 JSON 模板，例如 `{"prompt":"$prompt","reference_image":"$image","width":"$width","height":"$height"}`。替换后的宽高为数字，`$image` 为内嵌 PNG 的 Data URL，`$recipe` 为完整导出对象。

支持直接响应图片，或在 JSON 中返回 `url`、`image_url`、`image`、`b64_json`、`image_base64` 等字段，也会读取 `data` 或 `images` 数组中的首项。异步任务的编号和状态会显示在响应内容中。接口配置和令牌存于当前页面，刷新后会清空。应用仅在点击「生成新视角照片」时发送剪裁后的参考图和请求参数。

## 内置示例图

`public/assets/camera.webp` 由内置 ImageGen 生成，转换为 WebP 时保留了透明通道。生成提示词如下。

> Product photography asset for a professional camera-angle editing app. Single vintage medium-format camera, burnt-orange pebbled leather body panels, matte black bellows and concentric big black glass lens, anodized gunmetal machined controls, tiny unmarked dials, a few brushed chrome highlights. A genuine transparent background with alpha. Floating isolated clean cutout, no cast shadow or ground, no props, no brands, no lettering. Camera front faces viewer with a slight turn showing its right side, just above lens height so top plate is visible, subtle three-quarter perspective. Wide squat silhouette framing, the camera takes up most of the frame with even small margins. Large circular highly detailed optical lens, subtle cool reflection in the dark glass. Premium photorealistic hard surface materials, strong controlled studio key and soft rim lighting. Visual color balance mostly deep black and warm orange. No graphics other than the photographed object.
