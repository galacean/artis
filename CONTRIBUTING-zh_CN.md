# 参与贡献

[English](./CONTRIBUTING.md) | 简体中文

感谢你参与 Artis。涉及较大改动或行为变化时，请先在 Issue 中讨论方案。

## 准备环境

安装 Node.js 24 或更高版本和 pnpm 10 或更高版本。在仓库根目录运行以下命令。

```bash
pnpm install --frozen-lockfile
```

## 修改与验证

- 每次改动聚焦一个目标。行为变化需有测试覆盖。
- 修改公开 API、命令、环境要求或发布行为时，同步更新包 README 和站点文档。双语页面请同时维护两个版本，检查各自的链接。
- 提交媒体、字体、图标等素材前，确认来源和公开使用权限。未经明确授权，请勿提交内部资料。
- PR 标题和每条提交信息均遵循 Conventional Commits，例如 `fix(canvas): 缩放后保留选区`。CI 使用目标分支的 [commitlint 配置](./commitlint.config.mjs)。commitlint 对自动生成消息的默认豁免仅适用于提交。
- 发起 Pull Request 前运行 `pnpm ci:verify`。按[改动范围](./docs/developing-zh_CN.md#校验)选择局部测试和 CI 单独执行的检查。

## Pull Request

说明用户能观察到的变化、兼容性或发布影响，以及已执行的验证。仅在文档流程明确要求时提交生成物。

### CodeRabbit 评审

维护者需先授权 [CodeRabbit GitHub App](https://docs.coderabbit.ai/platforms/github-com) 访问本仓库。按[仓库配置](./.coderabbit.yaml)，CodeRabbit 会自动评审提交到默认分支的非草稿 PR。后续推送时只检查新增改动。CodeRabbit 不会自动批准 PR。

我们要求 CodeRabbit 用英文和简体中文撰写评审摘要、行内问题说明和修改建议，英文在前，中文在后，两种语言均直接显示。同一条评论里的代码和补丁只展示一次。对话时，CodeRabbit 使用提问者的语言回复。

公共 API 有变动时，评审会关注受影响的入口、已有调用方的兼容性和必要的迁移步骤，也会检查示例和各语言手册是否与实现一致。

草稿阶段如需反馈，可在 PR 评论中发送 `@coderabbitai review`。如需重新检查全部改动，可发送 `@coderabbitai full review`。详见[评审命令](https://docs.coderabbit.ai/guides/commands)。
