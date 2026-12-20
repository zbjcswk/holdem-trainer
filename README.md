# Hold’em Trainer · 德州扑克实战陪练

在浏览器里打开 **River Poker**，也可以用 Codex 对话练习。两个入口共用同一套六人桌引擎，程序负责发牌、对手行动、边池与结算。网页提供牌局记录、下注滑块、战绩和结算重放，Codex 还能用当时已知的信息讨论每手决策。

**虚拟筹码 · 盲注 1/2 · 每人 200 起步 · Python 3.9+ · 只用标准库**

![River Poker 在模拟牌桌上展示公共牌区域、当前手牌、行动记录和下注控制](docs/table.png)

一个 [Codex Skill](skills/holdem-trainer/SKILL.md) 包含两张牌桌。新开桌时未指定桌名，默认进入 **13桌**。阿尔法咖喱桌自带两套训练好的策略，练习时用 CPU 即可，无需下载模型或连接训练服务器。

| 直接发给 Codex | 对手策略 | 命令行入口 |
| --- | --- | --- |
| `$holdem-trainer 开13桌` | 五种对手风格，使用规则和抽样估计 | `holdem.py` |
| `$holdem-trainer 开阿尔法咖喱桌` | 翻前使用强化学习策略，翻牌、转牌和河牌结合 PPO 与原有打法 | `holdem_postflop.py` |

## 在浏览器中玩

**Windows 快速启动**　[下载 ZIP](https://github.com/zbjcswk/holdem-trainer/archive/refs/heads/main.zip)，完整解压，双击 `play.cmd`。需要已安装 Python 3 和 `py` 启动器。程序会自动选择本机端口，在浏览器打开牌桌。存档位于解压目录下的 `practice`。打牌时保持终端打开，按 Ctrl+C 可停止服务。

**接续原有牌局**　使用开局时相同的 Python 版本和练习目录。已安装 Skill 时可告诉 Codex「用 $holdem-trainer 打开网页版」。也可在仓库根目录运行以下命令，将 `--state-dir` 后的路径换为原练习目录。

```powershell
py -3 -X utf8 -B skills/holdem-trainer/scripts/web_server.py --state-dir "./practice" --open
```

```sh
python3 -X utf8 -B skills/holdem-trainer/scripts/web_server.py --state-dir ./practice --open
```

服务仅监听本机。默认访问 [本地牌桌](http://127.0.0.1:8765/)，端口被占用时可追加 `--port 0` 并使用终端显示的地址。浏览器只加载本地资源，直接双击 HTML 无法启动牌局。

- 左上角切换牌桌，点击「开始发牌」开局。刷新会恢复当前决策。若想指定牌桌，可在网址末尾加 `?table=alpha` 或 `?table=13`。
- 按 **F** 弃牌、**C** 过牌或跟注、**R** 按所选金额下注或加注。加注显示本轮累计投入，全下前需确认。
- 你和对手跟注、下注或加注时，筹码从座位推到桌面。移动时的 **+数字** 表示本次补入的筹码，落桌后显示本轮累计投入。已投 2 再加注至 8 时，会推出 **+6**。
- 每手结算后，桌面亮出六名玩家的全部底牌，包括已弃牌的玩家。点「下一手」才会重新发牌。对局进行时只能看到自己的底牌。
- 弃牌后，两张手牌会翻面落入弃牌堆，网页快速播放剩余行动。点「快进到亮牌」或按 **→** 可直接查看结算。想跳过本手查看过程时，可点「快进到下一手」。系统开启「减少动态效果」时将省略扔牌和推筹码动画。
- 点击「本手回顾」查看行动和底池赔率，点击「封牌」核验并复制凭据。网页服务进程临时保留上一手的结算，到下一手、补码或服务退出为止。不要同时在网页和终端操作一手牌。
- 两张桌上的小陈默认使用照片头像。若想切回熊猫头像，在本机 `scripts/web/index.html` 的 `<html>` 标签中删去 `data-chen-photo` 属性，再刷新网页。
- 「训练」显示当前实战策略。如果有自己的训练数据，可传入 `--training-file <本地状态 JSON 路径>`，每 10 秒读取一次进度。支持 `state`、`hands`、`target`、`epoch`、`steps`、`speed`、`synced_at`（Unix 秒）等字段。公开安装包不含远程连接配置。
- 当 `stage` 为 `phase3` 或 `phase4` 时，面板显示训练分支、候选验证和独立终验。第四阶段用 `arm` 区分手牌范围估计（`range`）、跨轮下注规划（`plan`）和自我博弈联赛（`league`）。评测时按 `eval_hands` 和 `eval_target` 显示已完成和剩余的配对组数。
- 只有训练结束（`state` 为 `finished`）、终验通过（`passed`）且本机已启用该模型（`deployed`）时，面板才会将该阶段标为现役。状态文件只用于显示，修改数值不会切换模型。

## 安装 Codex Skill

### 用 GitHub 仓库地址安装

复制整行发给 Codex。安装完成后，在下一条消息里选择上表中的一种牌桌。

```text
请用 $skill-installer 安装 https://github.com/zbjcswk/holdem-trainer/tree/main/skills/holdem-trainer
```

### 下载后本地安装

也可以[下载仓库 ZIP](https://github.com/zbjcswk/holdem-trainer/archive/refs/heads/main.zip)，解压后在包含 `install.py` 的目录运行以下命令。Windows 可将 `python3` 换为 `py -3 -X utf8`。两种安装方式任选其一。

```sh
python3 install.py
```

本地安装器默认将 Skill、网页资源和两套策略复制到 `~/.agents/skills/holdem-trainer`。只在某个项目使用时，可以在那个项目内运行 `python3 /path/to/install.py --skills-dir .agents/skills`。

**更新已有安装**时，先结算各桌未完的手牌，将旧版 Skill 移到技能目录之外备份，再用原方式安装。安装器遇到同名目录会停止。练习目录中的牌局存档可以保留。

安装后在 Codex 中打开一个练习目录。没有识别到 Skill 时重启 Codex，详见 [OpenAI 的 Skill 使用与安装说明](https://developers.openai.com/codex/skills/)。

## 开始第一手

```text
$holdem-trainer 开阿尔法咖喱桌，轮到我时停下。行动前不提示，结束后复盘。
```

也可以说「我在学底池赔率，到我时先让我自己算，结算后再纠正」或「今天只打三手，然后总结」。暂停时直接说「先不玩了」。下次在同一练习目录输入 `$holdem-trainer 继续阿尔法咖喱桌` 或 `$holdem-trainer 继续13桌`。

| 想做什么 | 对话示例 |
| --- | --- |
| 无人下注时过牌 | 过牌 / check |
| 跟到当前金额 | 跟 / call |
| 下注或加注到指定总额 | 下注 12 / 加到 42 |
| 弃牌或全下 | fold / all-in |
| 查看筹码 | 看账本，列出各家补码和净盈亏 |
| 检查结算 | 用刚才的封牌凭据重放这一手 |

**加到 42** 表示本轮累计投入 42。如果本轮已投 10，就再补 32。仅输入数字时，等于应补金额或跟齐后的总额都表示跟注。建议用「加到」消除歧义。

## 在练什么

五位模拟对手分别采用偏紧、常规、紧凶、松凶和偏爱跟注的打法。他们根据自己的两张牌、公开牌面、下注历史、有效筹码和公开统计做决定。每十手会提供一组统计。

阿尔法咖喱桌的翻前策略和翻后 PPO 网络各训练了 600 万手自我博弈。两套策略在练习时保持固定，各角色采用学习策略的频率不同。翻前策略用于部分开池、隔离加注和大盲防守。翻后仍有四人或更多人、筹码较浅或底池较大时，对手沿用 13桌的打法。训练结果只反映模拟对手之间的表现，不能推断对真人的胜率。

### 封牌与复核

开局时在聊天里保留完整的 SHA-256 摘要。结算后再给出 `proof` 和 `moves`。前者是封牌原文，后者是你的实际行动序列。核验时请使用**开局前的摘要**。程序会先比对摘要，再尝试按动作重放。可请 Codex 完成，也可以在仓库根目录运行以下模板，替换三个引号里的字段，保留引号。

```sh
python3 -B skills/holdem-trainer/scripts/holdem.py verify 'COMMITMENT' 'PROOF' 'MOVES'
```

- `proof` 的 UTF-8 原文不含结尾换行。按竖线划分为协议版本、手数、牌序、行动种子、起始筹码、开局统计、引擎摘要和 Python 版本。摘要不包含未来的玩家动作。请对照聊天中的实际行动检查重放日志。
- 牌序每两字符一张，T 表示 10，s/h/d/c 分别是黑桃、红桃、方块和梅花。第 1–12 张从小盲起发两圈。烧掉第 13、17、19 张，第 14–16、18、20 张是公共牌。
- 上例适用于 13桌。核验阿尔法咖喱桌时，将 `holdem.py` 换成 `holdem_postflop.py`。阿尔法咖喱桌会返回 `policy_sha256` 和 `post_policy_sha256` 两个策略摘要。完整重放需要使用开局时的程序、策略文件与 Python 版本。
- 摘要能检验封牌后牌序是否改变，无法证明首次发牌没有被筛选。只检查摘要可省略最后一个参数。

## 存档和隐私

两张桌的手数、筹码和存档彼此独立。以下路径都相对于当前练习目录。

| 牌桌 | 存档 |
| --- | --- |
| 13桌 | `.holdem-trainer/session.json` |
| 阿尔法咖喱桌 | `.holdem-postflop/.holdem-trainer/session.json` |

改名后，两张桌继续使用各自原来的存档。旧版 `.holdem-rl/` 目录中的存档会原样保留，新版不会读取或合并这些记录。

存档含正在进行的手牌，结算时删除该手的牌序、随机种子和动作，只保留总账、手数与统计。存档未加密，进行中的牌局请勿查看或共享。聊天里已发出的内容由聊天客户端保留。

- 牌局中断后用同一工作目录续玩。开局和查看状态不会替你执行动作。每次行动都校验回合编号，旧请求不能重复下注。
- 电脑对手清零后下一手补 200。玩家清零后须主动要求补码。净盈亏等于结算筹码减 200 再减累计补码。
- 运行程序本身不联网。Codex 会处理对话和脚本的公开输出。不要提交练习存档。若希望另起一桌，换一个练习目录即可。

## 命令行和测试

也可单独使用脚本，返回 UTF-8 JSON。以下命令在仓库根目录运行阿尔法咖喱桌。玩 13桌时将脚本名换为 `holdem.py`。存档不要放在 Skill 安装目录内。

```sh
python3 -B skills/holdem-trainer/scripts/holdem_postflop.py start
python3 -B skills/holdem-trainer/scripts/holdem_postflop.py show
python3 -B skills/holdem-trainer/scripts/holdem_postflop.py balance
```

使用最新输出中的 `turn` 替换 TURN，根据 `legal` 选择一个动作，如 `act TURN call`、`act TURN raise 12`。先于子命令传入 `--state-dir 目录` 可指定存档位置。`balance` 展示已结算的总账。运行测试不会打开你的练习牌桌。

```sh
python3 -B -m unittest discover -s tests -v
```

## English quick start

On Windows with Python installed, extract the repository and double-click `play.cmd`. On other systems, run `python3 -B skills/holdem-trainer/scripts/web_server.py --state-dir ./practice --open`. The web UI runs on localhost in Chinese. Use the same folder and Python version to resume.

Run `python3 install.py` from the extracted repository. In a separate practice workspace, try “Use $holdem-trainer to start 阿尔法咖喱桌. Speak English, pause for my decisions, and review each hand after it ends.”

**13桌** is the default six-player play-money table. **阿尔法咖喱桌** adds a trained preflop policy and a postflop PPO network. Both run locally on CPU. Each table keeps its own save. Use the same workspace and table name to resume. The CLI emits Chinese logs and structured JSON.
