---
title: 桌面应用
description: 熟悉的工具台，搭配系统剪贴板与文件对话框。
---

当前桌面版本面向 **Apple Silicon macOS**，最低系统版本配置为 macOS 12。当前未发布或验证 Windows、Linux 与 Intel Mac 安装包。

## 选择安装包

[下载页](/download/)仅链接已发布 GitHub Release 中实际上传的文件：

- **DMG：** 包含 `kittray.app` 和 Applications 快捷方式的安装镜像。
- **App ZIP：** 同一个 macOS 应用的压缩包。
- **CLI 压缩包：** 独立命令行程序，不依赖桌面应用。

下载对应版本的 `SHA256SUMS` 文件，并在使用前比对压缩包的校验值。请将下面的文件名替换成你下载的文件名：

```sh
shasum -a 256 downloaded-file.dmg
```

## 签名状态

应用使用临时签名，**尚未通过 Apple Developer ID 公证**，macOS 可能显示安全提示。如果你的环境要求经过公证的应用，可以使用网页版本，或按组织的政策从源码构建。

## 本地运行与语言

Tauri 承载与网页共用的界面，通过 IPC 调用原生 Rust 核心。复制与保存使用系统适配器。工具计算不需要 Node.js、本地 HTTP 服务或互联网连接。

桌面界面默认英文，可以在顶部切换为中文，语言选择会保存在本地。切换语言保留当前工具、输入和参数。

使用独立命令行或网页版时，不需要安装或运行桌面应用。
