# 火山方舟用量源（volc-ark）

Paseo 用量数据源插件：把多个火山方舟账号的 Agent Plan 额度用量并列显示在 `paseo usage` 面板里。

## 依赖

先装 arkcli：

```bash
npm i -g @volcengine/ark-cli
```

插件按下面顺序找 arkcli 二进制：

1. `~/.npm-global/lib/node_modules/@volcengine/ark-cli/` 的两种原生二进制布局
2. `PATH` 里的 `arkcli`（`which arkcli`）
3. `~/.local/bin/arkcli`

都找不到时，用量面板该源下不显示任何账号，插件日志报告「未安装 arkcli」。

## 每个账号独立登录（独立 HOME）

火山方舟把登录态存在 HOME 目录下的 `.arkcli`（或 `.arkcli-bytecloud`）。多账号各自用一个 HOME 目录隔离：

```bash
# 账号A：用默认 HOME（~）
arkcli auth login

# 账号B：独立 HOME 目录
mkdir -p ~/.paseo-volc/acct-b
HOME=~/.paseo-volc/acct-b arkcli auth login
```

登录后确认状态：

```bash
arkcli auth status
HOME=~/.paseo-volc/acct-b arkcli auth status
```

## 账号配置：accounts.json

在 `~/.paseo-volc/accounts.json` 列出要显示的账号，`home` 支持 `~` 展开：

```json
[
  { "label": "个人A", "home": "~" },
  { "label": "个人B", "home": "~/.paseo-volc/acct-b" }
]
```

- `label`：面板里显示的账号名。
- `home`：该账号的 HOME 目录（存 `.arkcli` 登录态的地方）。

### 自动发现（文件不存在时）

若 `~/.paseo-volc/accounts.json` 不存在，插件自动发现：

- 默认 HOME（`~`），其中有 `.arkcli` 或 `.arkcli-bytecloud` 时算一个账号，label 用「默认账号」；
- `~/.paseo-volc/*` 下每个包含 `.arkcli` 或 `.arkcli-bytecloud` 的目录，label 用目录名；
- 没有登录态的目录跳过，不影响其它账号。

## 验证

```bash
paseo plugin reload volc-ark-usage-source
paseo usage ls --refresh
```

每个账号应显示一条记录，数值来自 `arkcli usage plan` 的额度快照（5 小时 / 每周 / 每月）。

面板同时显示百分比和绝对额度：左侧「使用情况」卡片只读 `windows`（各周期已用百分比），账户列表读 `balances`（剩余额度），本插件两者都输出。

## 常见错误

| 现象 | 原因与处理 |
| --- | --- |
| 该源下没有账号，插件日志报「未安装 arkcli」 | 没装 arkcli 或不在上面三个路径里；`npm i -g @volcengine/ark-cli` 后 reload |
| 某账号显示 error / 查询失败 | 该账号未登录或登录态过期；用对应 `HOME=... arkcli auth login` 重新登录 |
| 写了 accounts.json 但不生效 | 路径或 JSON 格式错（解析失败会回退自动发现）；确认文件在 `~/.paseo-volc/accounts.json` |
| 数值为空 / 无额度 | 该账号没有 Agent Plan 订阅，`arkcli usage plan` 无对应额度 |

## 关于数据

额度查询只读账号的 OpenAPI（`arkcli usage plan`），不调用模型、不产生推理费用，与你把模型接在哪个 coding agent 无关。
