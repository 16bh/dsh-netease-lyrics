# dsh-netease-lyrics

**中文** · [English](README.en.md)

网易云音乐播放时，DeepSeek Harness 底栏中央显示封面、歌名、歌手、播控和同步歌词。

左侧显示歌曲信息，中间是上一首、播放或暂停、下一首和红心。右侧用单行大字显示当前歌词。悬停可查看被截断的文字。悬停封面、歌名或歌手名时，拖动封面左侧出现的六点手柄可横向移动整个播放器，松手后记住位置。

鼠标悬停封面、歌名或歌手名时，歌名旁会显示分享图标。点击即可复制歌名、歌手和网易云歌曲链接。

## 要求

- macOS：歌词和播放状态都来自系统的 Now Playing 信息。
- 网易云音乐桌面版，并且是当前媒体来源。
- Homebrew 的 `media-control`：`brew install media-control`。
- DeepSeek Harness 0.2.2-rc.5 或以上。

红心要读写网易云音乐「控制」菜单里的「喜欢歌曲 / 取消喜欢」，所以需要在「系统设置 → 隐私与安全性 → 辅助功能」里允许 DeepSeek Harness；没有这个权限时歌词和切歌仍然可用，红心会提示需要权限。

## 安装

跟随 dsh-market 的更新（推荐）：

```sh
dsh plugin --profile <profile> add https://github.com/16bh/dsh-netease-lyrics/releases/latest/download/dsh-netease-lyrics.tgz
```

锁定到某个版本：

```sh
dsh plugin --profile <profile> add github:16bh/dsh-netease-lyrics#v0.1.0
```

从本地检出的目录装（`link:`，改完即时生效）：

```sh
git clone https://github.com/16bh/dsh-netease-lyrics.git
dsh plugin --profile <profile> add link:$PWD/dsh-netease-lyrics
```

宿主端在启动时注册自己的路由，装完重启 DSH 一次；浏览器端随页面刷新生效。

## 歌词是怎么对上的

宿主端用 `media-control stream` 读取系统播放信息，只要当前来源是网易云音乐（`com.netease.163music`）就取歌名、歌手、专辑、时长和播放进度。

浏览器端每 1.5 秒请求一次插件自己的路由（`/dsh-netease-lyrics/api/playback`），路由返回当前曲目和歌词行，前端按播放进度定位当前歌词，在下一句开始时切换。封面按当前曲目单独从 macOS 播放信息读取。

歌词本身用「歌名 + 歌手」查网易云，再用时长（相差 4 秒以内）和专辑做消歧；两首候选同样接近时宁可不显示歌词，也不显示错误的那首。曲目信息不变时歌词会被缓存。

## 按钮

- 上一首 / 播放 / 暂停 / 下一首：通过 `media-control` 发给网易云音乐，发之前先确认当前曲目没变，避免操作到已经切走的那首歌。
- 红心：由 `osascript` 执行 `heart.js`（JavaScript for Automation），读出「控制」菜单里那一项是「喜欢歌曲」还是「取消喜欢」，再点击它。
- 所有请求都要带 `x-dsh-netease-lyrics: 1` 并通过宿主连接服务的 owner 校验，外部来源拿不到播放数据。

## 实现说明

- `index.js` 是宿主端：消费 `media-control stream` 的 NDJSON，缓存歌词，注册上面那条路由。
- `client.js` 是浏览器端：往 `shell.overlay` 插槽注册组件，再用 `createPortal` 把歌词和控件放进底栏（`[data-shell-bottom]`）的中列。
- `heart.js` 是辅助功能脚本，单独一个文件是因为它由 `osascript` 执行，不在 Node 里跑。
- 没有构建步骤，没有运行时依赖；主题色全部来自宿主的 `--dsw-*` 变量，浅色和深色都跟随宿主。

## 许可

MIT
