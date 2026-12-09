# DSH 网易云歌词

在 DeepSeek Harness 底栏中央显示网易云音乐当前曲目的同步歌词。每到下一句就向上切换，暂停时保留当前歌词。没有同步歌词时显示歌名。

要求 macOS 和 DeepSeek Harness 0.2.2-rc.5 或以上。需要网易云音乐桌面版，并安装 Homebrew 的 `media-control`。

```sh
brew install media-control
dsh plugin --profile desktop add "link:$PWD"
```

在插件目录执行安装命令。插件读取 macOS 当前媒体来源的歌名、歌手和进度，使用歌名和歌手向网易云音乐查询曲目与歌词。
