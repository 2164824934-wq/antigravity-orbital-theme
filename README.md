# Antigravity Orbital · 星轨

星轨是 Windows 版 Google Antigravity **桌面 App** 的非官方主题。点击模型或图标后，菜单保持打开，可以接着拖动滑杆调整推理强度。开屏动画和星空背景都在客户端原窗口内显示。

Orbital is a Windows theme for the Google Antigravity desktop app. Switch models and adjust reasoning effort in the same open menu, then return to the workspace with an animated night sky.

[下载 Windows 版 / Download](https://github.com/2164824934-wq/antigravity-orbital-theme/releases/download/v1.2.1/Antigravity-Orbital-v1.2.1-Windows.zip) · [English quick start](#english-quick-start) · [报告问题 / Report a bug](https://github.com/2164824934-wq/antigravity-orbital-theme/issues/new?template=compatibility.yml)

![Antigravity 2.39.0 桌面实机，连续切换 Gemini 与 Claude，拖动推理强度滑杆到最高档](preview/model-picker-2.39.webp)

*Antigravity 2.39.0 实机，约 7 秒。/ Recorded in the desktop app. [查看 2.36.0 修复前后对比](preview/model-switch.webp)*

## 安装与还原

1. 确认使用 Windows x64 版 Antigravity **桌面 App**，并在终端运行 `node --version`。需要带 `node:sqlite` 的 **Node.js 22.13 或更高版本**。客户端版本见下方兼容性表。
2. 下载并完整解压 Windows 安装包。发布页提供 ZIP 的 SHA-256，可用 PowerShell 的 `Get-FileHash` 核对。[下载与校验值](https://github.com/2164824934-wq/antigravity-orbital-theme/releases/tag/v1.2.1)
3. 正常退出 Antigravity，双击 **Install.cmd**。看到安装成功提示后，用原来的快捷方式启动。
4. 需要还原时，退出客户端，双击同一包里的 **Uninstall.cmd**。要换安装位置，先从旧位置卸载主题，再对新位置运行安装器。

安装器默认查找 `%LOCALAPPDATA%\Programs\Antigravity\resources\app.asar`。使用自定义路径时，安装和卸载都要指定同一个文件。

```powershell
.\Setup.ps1 -Action Install -AppPath 'E:\Apps\Antigravity\resources\app.asar'
.\Setup.ps1 -Action Uninstall -AppPath 'E:\Apps\Antigravity\resources\app.asar'
```

如果 Windows 提示下载的脚本无法运行，请先核对发布页的 SHA-256，然后在 ZIP 属性里勾选「解除锁定」并重新解压。也可以用 Git 克隆本仓库。装过其他来源的同名主题时，请先使用原安装包的还原工具。

## 使用

- **模型菜单**支持点击图标或模型名称。新版客户端已有模型图标时沿用原图，缺少图标或图片加载失败时用主题自带的图形补上。提供多档推理强度的模型会显示滑杆，松手保存。滑杆获得键盘焦点后也可用方向键调整。按 Esc 或点击菜单外部可以关闭。
- **开屏与工作区**共用星系、月面和星屑图层，响应系统的「减少动态效果」设置。
- **本机用量**提供概览、模型和配额页签。前两个页签支持 7、30、90 天及工作区筛选。指标来自本机索引和统计文件，配额需要已安装的 Context Meter 提供读数。缺少数据时显示空状态或「—」。

![模型标志和菜单顶部的推理强度滑杆](preview/model-icons.png)

[观看 2.39.0 开屏到首次使用页](preview/startup-2.39.webp) · [观看 2.36.0 开屏到工作区](preview/startup.webp) · [观看满档滑杆的粒子效果](preview/model-effort.webp)

## 兼容性与验证

安装器会校验客户端版本和归档成员，注册 `orbital-startup`，并修改 `app.asar` 以加载主题。原始归档备份保存在 `%LOCALAPPDATA%\AntigravityOrbitalTheme\backups`。升级客户端前建议先卸载主题。此发行包面向 Windows x64 桌面 App，独立的 Antigravity IDE 使用另一套版本号。[Google 官方版本列表](https://antigravity.google/releases/)

| Windows x64 客户端 | 本次验证 |
| --- | --- |
| 2.36.0 | 从主题 v1.2.0 升级、重复安装、保留备份并换目录重装。卸载后归档和原有配置逐字节还原。 |
| 2.39.0 | 在 Google 签名的客户端副本上验证了开屏交接、六行模型各显示一个图标、连续三次切换、拖动滑杆到最高档、按 Esc 关闭后重新打开并保留档位。安装与换目录重装后均可还原。 |

模型菜单的浏览器回归覆盖连续切换、原生菜单重建、拖动后重新打开、键盘操作和 Esc 关闭。维护者可以在 Windows 上对自己的客户端副本运行安装回归测试，测试只修改工作目录里的两份归档副本。GitHub Actions 使用固定校验值的 Google 2.39.0 安装包运行同一套安装回归。[测试脚本](tests/Test-Installer.ps1) · [Windows 自动测试](https://github.com/2164824934-wq/antigravity-orbital-theme/actions/workflows/windows.yml)

```powershell
.\tests\Test-Installer.ps1 -StockArchive 'E:\Apps\Antigravity\resources\app.asar' -WorkRoot 'E:\OrbitalTests'
```

## English quick start

1. Use the Windows x64 **Antigravity desktop app 2.36.0 or 2.39.0** and **Node.js 22.13+** with `node:sqlite` on PATH. Run `node --version` to check Node.js.
2. Download and extract the Windows ZIP. Compare `Get-FileHash` on the ZIP with the published SHA-256. [Release and checksum](https://github.com/2164824934-wq/antigravity-orbital-theme/releases/tag/v1.2.1)
3. Quit Antigravity, run **Install.cmd**, and open the app from its usual shortcut.
4. To roll back, quit the app and run **Uninstall.cmd**. For a custom installation, pass the same `-AppPath` to both commands as shown above. Uninstall before moving the app or upgrading to another desktop version. Original archive backups stay on your computer.

To report a compatibility issue, include your Windows, Antigravity, Node.js and theme versions, the steps you took, and what happened. Reports can be in English or Chinese. [Open a compatibility report](https://github.com/2164824934-wq/antigravity-orbital-theme/issues/new?template=compatibility.yml)

## 许可与致谢 / License and credits

原创脚本与样式采用 MIT 许可。模型图标、客户端品牌标识、星空图层及视觉参考的来源单独列出。The project’s original scripts and styles are MIT-licensed. [MIT 许可](LICENSE) · [素材来源与第三方声明 / Asset credits](ASSETS.md)
