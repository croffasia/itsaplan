# OnlyOffice 集成

英文版：[onlyoffice-plan.md](./onlyoffice-plan.md)。

把已有 OnlyOffice Document Server 接到 It's a Plan，用于编辑任务附件并保存回去。  
Markdown Docs 仍是默认文档编辑器。

## 行为

实例管理员在 **god 模式**（`/god/onlyoffice`）配置一台 Document Server。  
有工作项编辑权限的成员，用 OnlyOffice 打开 Word / Excel / PowerPoint 附件，保存后写回**同一条附件**（`publicId` 不变）。

未配置或关掉时，行为和原来一样：只能预览。

## 配置

| 部分 | 做法 |
| --- | --- |
| 页面 | `/god/onlyoffice` |
| 接口 | `GET` / `PUT /god/onlyoffice-settings` |
| 存储 | 加密进 `app_secret`（键名 `onlyoffice`）；接口只返回 `hasJwtSecret` |
| 分区 | god sections：`onlyoffice-settings` → `onlyoffice` |
| CSP | 公开 `GET /onlyoffice-origins`；web 代理把它放进 `script-src` / `frame-src` / `connect-src` |

字段：

- `enabled`
- `documentServerUrl`：Document Server 地址（不要末尾斜杠）
- `jwtSecret`：与 Document Server 共用；保存时留空表示不改已存密钥
- `jwtHeader`：Document Server 发送 JWT 时用的 HTTP 头；空表示 `Authorization`（Bearer）。若使用自定义头（如 `VuethorizationJwt`）请填写
- `callbackBaseUrl`：Document Server 拉文件和回调用的 api 绝对地址；空则用 `API_URL`

## 编辑与保存流程

1. 有附件编辑权限的成员点「用 OnlyOffice 编辑」。
2. `POST /attachments/:publicId/onlyoffice` 返回带 JWT 的 Document Server 配置。
3. 前端加载 `api.js`，打开 `DocsAPI.DocEditor`。
4. Document Server 从 `GET /attachments/:publicId/raw` 拉文件（无需登录会话）。
5. 保存后（`status` 为 2 或 6），Document Server 带 JWT 回调
   `POST /onlyoffice/callback/attachments/:publicId`。
6. api 校验 JWT。`status`、`url` 与文档 `key` 必须出现在该 JWT 里（不能只靠未签名的 JSON body）。
   签名里的 `key` 必须以路径中的 `publicId` 开头；下载 URL 的 origin 必须与配置的
   Document Server 一致。随后替换附件内容。响应体流式读取，上限 100 MiB。

保存下载**不走** `pinnedFetch`：内网私有地址会被 SSRF 防护拦住。信任边界是管理员在 god 模式里填写的 Document Server origin。

## 本阶段不做的事

- 整站只配一台 Document Server；不做团队覆盖。
- 只做任务附件（不做倡议附件、不做 Docs 树里的 Office 页）。
- Compose 不强制自带 OnlyOffice。
- Agent 仍用 `view_attachment` 读保存后的文件。

## 网络检查清单

- 浏览器能打开 Document Server。
- Document Server 能访问 api（拉文件 + 回调）。
- 两边 JWT 密钥和请求头名称一致。
- 若 api 使用自签 HTTPS 证书，需在 Document Server 上信任该证书（或对该主机关闭 TLS 校验），或让 `callbackBaseUrl` 指向 OO 能访问的地址。

## 本机实测（2026-12-29）

探测地址：`http://192.168.0.22:59082/`。

| 项 | 结果 |
| --- | --- |
| 产品 | ONLYOFFICE Docs **Community Edition** |
| 版本 | **9.4.0** |
| 健康检查 | `GET /healthcheck` → `true` |
| 编辑器 API | `GET /web-apps/apps/api/documents/api.js` → 200 |
| JWT | 已开启；`CommandService` 无 token 返回 `{"error":6}` |
| 环境变量示例 | `JWT_ENABLED=true`，`JWT_SECRET=…`，`JWT_HEADER=VuethorizationJwt`（自定义头，不是默认 `Authorization`） |
| 测试例程 | `GET /example/` → 502（不影响当 Document Server） |
| WOPI | `/hosting/discovery` → 404（走 Docs API，不依赖 WOPI） |

同网段 It's a Plan：

| 项 | 值 |
| --- | --- |
| 本机 | `192.168.0.26` |
| `APP_URL` | `https://192.168.0.26:4150` |
| `API_URL` | `https://192.168.0.26:4150/api` |
| 证书 | Pingap **本地开发 CA** |

建议配置：

- `documentServerUrl` = `http://192.168.0.22:59082`
- `callbackBaseUrl` = `https://192.168.0.26:4150/api`（需解决 OO 对自签证书的信任）
- `jwtSecret` = 与 Document Server 一致
- `jwtHeader` = `VuethorizationJwt`（与容器环境变量一致）

## 开源与贡献

| 问题 | 答案 |
| --- | --- |
| 开源吗？ | 是。主仓库 [AGPL-3.0](../../LICENSE)；`packages/runner` 是 Apache-2.0。 |
| 能改了自用吗？ | 能。 |
| AGPL 注意点 | 若把改过的版本以网络服务形式给别人用，需要按 AGPL 提供对应源码。 |
| 能提 PR 吗？ | 能。大功能建议先开 feature issue。 |
| CLA | 首次合入前要在 PR 上签 ICLA（见 [CONTRIBUTING.md](../../CONTRIBUTING.md)）。 |
