# Antigravity Orbital · 星轨

为 Windows 版 Antigravity 2.36.0 制作的非官方桌面主题。在客户端自己的窗口里，彗星汇成轨道，星系从画面下方移向左上角，真实工作区就绪后直接显现。

![窗口内的开屏动画](preview/startup.webp)

## 安装

1. 准备 Windows 桌面版 Antigravity **2.36.0** 和带有 `node:sqlite` 的 **Node.js 22.13 或更高版本**。在终端执行 `node --version` 可检查 Node.js 是否已加入 PATH。
2. 下载并完整解压 Windows 安装包，或用 Git 克隆本仓库。[下载 v1.2.0 Windows 安装包](https://github.com/2164824934-wq/antigravity-orbital-theme/releases/download/v1.2.0/Antigravity-Orbital-v1.2.0-Windows.zip)
3. 正常退出 Antigravity，双击解压目录里的 **Install.cmd**。看到安装成功提示后，用原来的快捷方式打开 Antigravity。

安装器默认查找 `%LOCALAPPDATA%\Programs\Antigravity\resources\app.asar`。自定义安装目录可在项目目录的 PowerShell 中运行下面的命令，将示例路径换成自己的路径。

```powershell
.\Setup.ps1 -Action Install -AppPath 'E:\Apps\Antigravity\resources\app.asar'
```

如果 Windows 提示下载的脚本无法运行，请核对发布页上的 ZIP 文件 SHA-256，然后在 ZIP 的「属性」中勾选「解除锁定」并重新解压。也可以用 `git clone` 获取项目。已经装过同名主题的本地定制版时，请用原安装包的还原工具卸载旧版，再安装这个发行包。

## 使用

- **开屏与背景**　在主页和聊天页，远处的星系保持稳定，星屑缓慢上浮，近处的月面纹理沿地平线转动。主题响应系统的减少动态效果设置。
- **用量与配额**　主页提供概览、模型和配额三个页签。概览与模型页支持近 7、30、90 天及工作区筛选。用量来自本机已有索引和统计文件；配额与聊天输入区读数取自已安装的 Context Meter。缺少可读数据时显示空状态或「—」。
- **模型选择**　模型名称前带有标志。Gemini 显示彩色四角星，Claude 显示橙色放射标，GPT 和其他受支持的 OpenAI 模型显示结形标志，Orchestrator 显示三节点图标。点击图标或名称即可选择，列表会保持打开。
- **推理强度**　模型支持多个档位时，可在列表里直接拖动滑杆，松手保存。拉满时轨道会显示流动的粉白色粒子。按 Esc 或点击菜单外部即可关闭。

![模型名称前的标志和菜单顶部的推理强度滑杆](preview/model-icons.png)

![修复前后切换模型的实机对比](preview/model-switch.webp)

![满档滑杆的实机粒子效果](preview/model-effort.webp)

## 卸载与兼容性

正常退出 Antigravity，在项目目录双击 **Uninstall.cmd**。使用了自定义路径时，请用相同的参数运行 `Setup.ps1 -Action Uninstall`。还原后按原方式启动客户端即可。

安装器会注册 `orbital-startup`，并修改本机 Electron 客户端的 `app.asar` 以加载窗口主题。安装前校验版本与归档成员，在 `%LOCALAPPDATA%\AntigravityOrbitalTheme\backups` 保留本机备份。升级 Antigravity 前建议先卸载主题。当前安装器只接受 2.36.0。

## 素材和数据

星空由本项目生成的四张天体图层组成。Antigravity 品牌图形取自本机客户端。模型品牌图形来自 LobeHub Icons，已嵌入主题，显示时无需联网。MIT 许可随图形保存在 `theme.css` 中。各品牌名称与标志归相应权利人所有。主题在本机读取和汇总用量数据。[LobeHub Icons](https://github.com/lobehub/lobe-icons)

视觉灵感来自 gggGalvin 展示的 Antigravity 美化效果。[观看原作品](https://www.douyin.com/video/7715815966353442786)
