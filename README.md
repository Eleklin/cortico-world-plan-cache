# ChatGPT 套餐缓存优化

**和 coo 聊得更久，让 GPT 套餐额度更耐用。**

在长对话里，即使只说一句话，模型也可能再次收到几万 Token 的上下文。这个 World 帮助 coo 在连续请求间复用已缓存的输入，并显示每次有多少输入仍需重新处理。沿用 Coopanion 自带的 ChatGPT 套餐连接，无需新增供应商或重新登录。

> 第三方实验性扩展，未获官方认证。当前验证环境：Windows、Coopanion **0.2.30 / 0.2.31**、Coo Provider **0.4.0**、World API **6**。应用版本或客户端实现不匹配时跳过优化。API Key、中转站、DeepSeek 和 Gemini 连接不在处理范围内。

## 如何使用

1. 备份设置及已有的本地修改。安装扩展时，宿主的包管理器可能重新安装其他扩展，覆盖手工修改。若已有同类加载器补丁，不要叠加；还原该补丁并重启后再切换。
2. 在 Coopanion 的 World 扩展管理中选择本地安装，指定包含 `package.json` 的扩展目录。下载 `.tgz` 后请先解压并选择其中的 `package` 文件夹。安装后保留这个目录。
3. 在 World 列表启用「ChatGPT 套餐缓存优化」。确认面板显示「已接管套餐请求」，再用原来的 ChatGPT 套餐连接正常对话。
4. 点击「刷新」查看命中情况。刷新不消耗模型额度。首次请求可能零命中；如果连续三次零命中，面板会提醒你检查。请先暂停测试，核对版本、当前连接、模型切换及上下文变化。

在没有请求进行时停用 World 即可撤销优化。若要卸载，请先停用，再移除扩展并重启。宿主可能保留本 World 的设置。

## 一次实际使用记录

2026-12-23，在 Windows 版 Coopanion 0.2.30 中使用 beta.1 和 GPT-6.3 Astra，主会话从约 9.8 万 Token 增长至 10.2 万 Token：

| 范围 | 输入 Token | 缓存命中 Token | 输入命中率 |
|---|---:|---:|---:|
| 首次请求 | 98,491 | 0 | 0% |
| 随后 16 次 | 1,603,729 | 1,600,400 | 99.79% |
| 全部 17 次 | 1,702,220 | 1,600,400 | 94.02% |

这是一次连续对话的样本。切换模型、长时间间隔或会话压缩都可能导致缓存重建。**输入命中率不能直接换算成套餐额度节省比例。** 两款 GPT-6.2 模型仅做过离线请求验证。

## 工作方式与开关

- 会话路由随 World 启用：仅官方套餐客户端、有效会话 ID、`gpt-` 模型、非诊断请求，新增按连接和会话生成的 `session-id`，保留原有缓存键。
- 系统提示缓存默认开启。只对主会话 GPT-6.3 Astra、GPT-6.2 Astra、GPT-6.2 Sol，把顶层 `instructions` 原文放入首条 `developer` 消息。更改位置可能影响模型行为。关闭后仍有会话路由。
- 闲聊同轮结束默认关闭。开启后只在主会话套餐 GPT 同时提供 `pet_say` 和 `end_turn` 时追加一行建议。开关通过宿主 `ctx.persist` 写到本 World 的配置，后续请求生效。切换设置可能重建缓存。

## 指标与限制

面板显示本次启用以来所有官方套餐连接、GPT 模型的主会话合计，含首次冷启动。仅计算最后一次尝试成功且返回有效计数的请求；命中率为累计缓存输入除以累计输入。未返回有效计数的成功请求单列。统计保留在内存中，停用、重启或清零后重置。实际命中与套餐额度由上游决定。

本扩展不读取登录文件或聊天日志，不写用户会话，不访问外部网络。运行时需要处理原有请求体及请求头，不保存其内容。使用内部注册表与 `AttachmentFallback.inner` 定位官方套餐原型，在内存中包装三个方法；指纹或宿主版本不一致时跳过。使用空目录名创建不发请求的探测对象。内部接口未获稳定性保证，升级需重新验证。**本地实验包，非官方认证。**

选用 World 是为了让用户能在保留现有连接的情况下启停优化。请求经过官方套餐客户端时才有机会设置会话标识和调整提示位置。此实现依赖内部方法，未来版本可能需要重新适配。遇到冲突时请保留原有环境并反馈应用版本、面板状态及去除个人信息后的计数；不要上传凭据、聊天记录或完整请求。

## English

**ChatGPT Plan Cache** is an experimental World for coo. Enable it to reuse your existing ChatGPT plan connection and inspect input cache metrics. No new provider or sign-in is required. Tested on Windows with Coopanion 0.2.30 and 0.2.31 and Coo Provider 0.4.0. It temporarily wraps internal client methods and skips incompatible builds. Disable the World while idle to restore the original behavior. Cache hits and quota savings are not guaranteed.

## 参考与许可

- [OpenAI 提示缓存说明](https://developers.openai.com/api/docs/guides/prompt-caching) · [缓存诊断](https://developers.openai.com/api/docs/guides/prompt-caching/diagnostics)
- [Coopanion](https://github.com/Pal-AI-Lab/Coopanion) · [Cortico 扩展市场](https://github.com/Pal-AI-Lab/cortico-extensions)
- [更新日志](CHANGELOG.md) · [AGPL-3.0-or-later](LICENSE)
