# Beyond 原声与制作说明

所有文件直接随 Founder Edition 提供。使用应用时没有远程媒体请求。点击播放器下方的来源链接会主动打开相应的 Wikimedia Commons 说明页。难度只是选材估计，标题中有为节选所拟的短标题。

## 真人视频

三个片段均出自 [NASA 拍摄的肯尼迪莱斯大学演讲](https://commons.wikimedia.org/wiki/File:President_Kennedy%27s_Speech_at_Rice_University.ogv)，1962 年 9 月 12 日。该页注明美国公有领域及 JFK Library 的版权状态。保留现场人声和掌声，节选后分别转码为 H.264/AAC 和 VP9/Opus，配英文听写及中文译文。片段名为本版编辑所拟。标注仅用于说明出处，不表示 NASA 或演讲者为本产品背书。

| 文件名 | 展示名 | 源片起点 | 长度 | 封面 |
|---|---|---|---|---|
| everest | Because It Is There | 17:30.47 | 21.20 秒 | 登山主题创作 |
| moon | We Choose to Go to the Moon | 08:46.12 | 55.70 秒 | [NASA / William Anders · AS08-14-2383](https://commons.wikimedia.org/wiki/File:AS08-14-2383.jpg)，1968 年阿波罗 8 号影像，裁切并转为 WebP |
| time | Fifty Thousand Years | 01:58.22 | 30.57 秒 | 视频截帧并转为黑白 |

tests/fixtures 的两个文件是第一段原声开头 3.1 秒的缩小版，供测试配对播放。

## 真人朗读

| 文件名 | 原文与录音来源 | 处理和许可 |
|---|---|---|
| alice | Lewis Carroll 原作，Kara Shallenberg 为 LibriVox [朗读第一章](https://commons.wikimedia.org/wiki/File:Alices_adventures_01_carroll.ogg) | 取 22.35 秒起的 37.45 秒，转 MP3。来源页标注 LibriVox 公有领域 |
| address | Abraham Lincoln 原作，Michael Scherer 为 LibriVox [朗读葛底斯堡演说](https://commons.wikimedia.org/wiki/File:LibriVox_-_Everrett_Copy_of_the_Gettysburg_Address_-_Michael_Scherer.ogg) | 取 22.60 秒起的 25.30 秒，转 MP3。来源页标注公有领域 |
| invictus | William Ernest Henley 原作，Neil Carmichael [朗读 Invictus](https://commons.wikimedia.org/wiki/File:Invictus.ogg) | 录音完整转 MP3，录音及本版字幕按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供 |
| road | Robert Frost 原作，Neil Carmichael [朗读 The Road Not Taken](https://commons.wikimedia.org/wiki/File:The_Road_Not_Taken.ogg) | 录音完整转 MP3，录音及本版字幕按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供 |

录音和原作的权利须分别看待。公有领域标注沿用来源的适用地说明，未作全球版权判断。本交付针对本机练习，未对外发布。

## 视觉与软件

登山、金色树林、白兔、海岸、林肯雕像为本项目使用 ImageGen 创作的主题配图。它们不代表录音实景，随播放器标明，未合成或替换任何人的声音。字幕由本版按原声分段、校时、翻译。

Newsreader 与 DM Sans 使用本地 WOFF2 字体，采用 SIL OFL。Lucide 为界面图标，Plyr 提供播放控制和 SVG。字体、播放器及其他随附开源软件的许可原文在 [public/licenses](../public/licenses/)。

## Immersive Reading · The Road Not Taken

- Robert Frost，《Mountain Interval》初版 1916。对照 [Project Gutenberg 电子本第 9 页](https://www.gutenberg.org/files/29345/29345-h/29345-h.htm) 与 [Wikisource](https://en.wikisource.org/wiki/Mountain_Interval/The_Road_Not_Taken)，第 5、8 行末用分号，第 10 行末用逗号。第 19 行按 Gutenberg 使用美式拼法 traveled。保留原诗的重复、虚词、四节和 20 行。个别弱读词可能与印刷文本听感不同。中文沿用仓库原有译文，按本项目原署名与许可保留。
- 适用范围为本地样板。美国原诗在公有领域。中国大陆参照[《著作权法》第二十二、二十三条](https://www.ncac.gov.cn/xxfb/flfg/flfg_532/202103/t20210309_50530.html)，作者 1963 年去世，自然人作品相应财产权保护期按一般规则已届满。保留署名并尊重作品完整性。其他地区特别是保护至作者去世后 70 年的地区，发布前需另核当地适用规则。
- [Neil Carmichael，2020-11-19](https://commons.wikimedia.org/wiki/File:The_Road_Not_Taken.ogg) 真人朗诵，原录音及随附转码、字幕、校时和有声演示视频采用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。录音者与诗人分别署名。沿用原仓库完整 MP3，无剪切、配乐、声线克隆或合成。视频将演示画面和这段原声同步后编码为 H.264/AAC。录音署名、来源和许可也见播放器右上角「播放与来源」。
- 本地 MP3 解码时长 53.115646 秒。SHA-256 为 29d02807e8f47cb3dbfba6a33c063cf9687017ae3702a17d93153eff57f07c21。利用本机 PocketSphinx 做强制对齐，配合分节试听、停顿和原始字幕校准行起点。该工具仅用于制作时间轴，产品运行不使用语音识别。相邻起点之间保留自然停顿，以实际媒体时钟为准。
- wood.webp 与 wood-wide.webp 是按创始人提供的构图参考，分别为本版生成的无字秋林配图，转为 WebP。界面文字、光带及按钮均独立绘制。没有将参考截图打包为背景。
