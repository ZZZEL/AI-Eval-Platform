# AI Eval Platform · 智能体评测平台

智能体评测平台的独立开发仓库。管理端可以配置评测对象与评测集、创建任务、查看执行轨迹和评分，并向专家分发题目。专家端支持逐题打分和批量提交。

项目从 [Agent-Eval-Platform](https://github.com/ZZZEL/Agent-Eval-Platform/tree/d17384efb7f91aaf9d027e04b607a4b5ed9efe1d) 的静态前端起步，包含 Python 协作服务、测试和开发文档。克隆后可独立运行，无需下载另一个仓库。

## 本地启动

使用 Python 3.9 或更高版本，在仓库根目录运行以下命令。协作服务只依赖标准库。

```sh
python3 scripts/review_server.py
```

1. 在 [管理端](http://127.0.0.1:8785/) 用 `admin` 和启动终端显示的临时密码登录。也可在启动前设置环境变量 `REVIEW_ADMIN_PASSWORD`。
2. 在「专家管理」复制一位专家的个人登录码。打开「评测任务」中的跨评测集综合评测，勾选题目并分发给该专家。
3. 在 [专家端](http://127.0.0.1:8785/expert) 用个人登录码进入工作台。完成评分并提交后，返回管理端查看「专家评审」。

只看前端时可直接打开 `index.html`。静态模式与协作服务各自保存分发数据。详见[使用说明](docs/使用说明.md)。

## 当前实现范围

- 协作服务将专家档案、分发记录和提交结果写入 `~/.agent-eval-platform.sqlite3`。可用 `--database` 指定路径。任务库和报告仍保存在管理端浏览器。
- 已包含四条脱敏的历史运行记录和一组跨评测集样例。新建任务采用模拟执行。真实任务调度、执行环境隔离、全量服务端存储和生产身份认证仍需开发。
- 自定义模型的连通性测试会请求配置的外部服务，可能产生费用。协作服务默认只监听本机，适合开发验证。

## 目录与文档

| 目录 | 用途 |
| --- | --- |
| [assets](assets/README.md) | 前端模块、样式和预置数据 |
| [scripts](scripts/) | 评审协作服务、镜像验证服务和导入工具 |
| [tests](tests/) | 前端行为、资源加载、服务接口和镜像测试 |
| [examples/image-agent](examples/image-agent/) | 镜像交互协议示例及离线测试包 |
| [docs](docs/) | 评测集接入、任务配置、评分及专家协作约定 |

开发时可查阅[评测集接入](docs/评测集接入设计.md)、[模型与运行框架](docs/模型与运行框架接入设计.md)、[任务执行配置](docs/评测任务执行配置.md)、[镜像协议](docs/智能体镜像接入.md)和[评审数据约定](docs/human-evaluation-contract.md)。

## 回归测试

使用 Node.js 22 或更高版本和 Python 3，无需安装 npm 或 pip 依赖。

```sh
node --test tests/*.test.cjs
python3 -m unittest discover -s tests -p '*_test.py'
```

默认测试使用仓库内的样例。若要运行可选的容器测试，请先启动 Docker，再执行 `RUN_DOCKER_TEST=1 python3 tests/image_server_test.py`。
