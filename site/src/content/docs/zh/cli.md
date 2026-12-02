---
title: 命令行
description: 把日常转换加入你的终端工作流程。
---

`kittray` 是独立的可执行文件，不依赖 Node.js、桌面应用或后台服务器。

## 安装

从 [GitHub Releases](https://github.com/syaning/kittray/releases) 下载对应的命令行压缩包，解压后运行 `./kittray --help`。将可执行文件放入 `PATH` 后，可以在任意目录运行 `kittray`。

也可以从源码构建：

```sh
git clone https://github.com/syaning/kittray.git
cd kittray
cargo build --release --locked -p kittray-cli
./target/release/kittray --help
```

## 查找工具

```sh
kittray list
kittray describe json
kittray json format --text '{"project":"kittray","ready":true}'
```

命令格式为 `kittray <tool> [operation]`。省略操作时使用该工具的第一个操作。`describe` 提供操作 ID、选项、默认值与输入示例。CLI 目录的原始显示文案仍为中文，工具和参数 ID 始终保持稳定。

## 文件与管道

```sh
printf '%s' 'hello' | kittray base64 encode
kittray base64 decode --input payload.b64 --output decoded.bin
kittray hash sha256 --input archive.zip
kittray qr text --text 'https://example.com' --format png --output qr.png
```

通过 `--text`、`--input` 或标准输入提供内容。`--input -` 显式选择标准输入。双输入工具还支持 `--secondary` 与 `--secondary-file`。

## 配置选项

```sh
kittray timestamp from-unix --text 0 --unit ms --to-tz Asia/Shanghai
kittray regex match --text 'hello 123' --set 'pattern=\d+'
kittray data-convert --text '{"name":"kittray"}' --options '{"from":"json","to":"yaml"}'
```

可以重复使用 `--set key=value`。能解析为 JSON 的值会作为 JSON 值处理，其余值作为字符串。

## 输出与退出码

默认输出工具原始结果。`--output-mode json` 返回包含 `ok`、`output` 或 `error` 的结构化响应。`--output` 写入文件；覆盖已有文件需要 `--force`，输入和输出不能是同一个文件。

| 退出码 | 含义           |
| ------ | -------------- |
| `0`    | 成功           |
| `2`    | 参数或输入无效 |
| `3`    | 输入输出失败   |

命令行中的文件、管道摘要与 Base64 操作支持流式处理。其他工具按完整输入处理并有相应上限，详见[行为与限制](/docs/limits/)。

## 批量图片处理

```sh
kittray image-convert --input a.png --input b.jpg --format webp --output images.zip
kittray image-compress --batch --input photo.png --format jpeg --output images.zip
kittray image-icon --input logo.png --set sizes=16,32,48,128,256 --output logo.ico
```

重复使用 `--input` 可批量导出图片 ZIP；`--batch` 也支持单文件 ZIP。归档包含成功结果与 `report.json`。部分或全部失败时仍写出归档，并以状态码 2 退出。JSON 输出模式返回包含 ZIP 数据与报告的一条结构化响应；批处理需要常规文件输入。

## PDF 工具

```sh
kittray pdf-pages merge --input a.pdf --input b.pdf --output combined.pdf
kittray pdf-pages extract --input document.pdf --set pages=1-3,5 --output selected.pdf
kittray pdf-images to-images --input document.pdf --set pages=1-3 --output pages.zip
kittray pdf-security encrypt --input document.pdf --new-password-file password.txt --output protected.pdf
kittray pdf-security decrypt --input protected.pdf --password-file password.txt --output decrypted.pdf
```

合并 PDF 或图片转 PDF 时可重复使用 `--input`。单个 PDF 可通过标准输入传入。密码文件使用 UTF-8 编码，读取时移除一个末尾换行。输出不能覆盖输入文件或密码文件，包括硬链接。
