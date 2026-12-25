import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { backendConfig } from '../../scripts/service-config.mjs';
import { option } from './options.mjs';
const base = option('url') ?? backendConfig().backendURL;
const token = (await readFile(option('token-file') ?? '.aa/open-backend/access-token', 'utf8')).trim();
const output = option('report') ?? '/tmp/artis-real-backend-smoke.json';
const report = {
  startedAt: new Date().toISOString(),
  mode: option('mode') ?? 'opensandbox',
  authenticated: false,
  workspaceReady: false,
  agentCompleted: false,
  canvasUpdated: false,
};
let conversationId;
const request = async (route, body, method = body === undefined ? 'GET' : 'POST') => {
  const response = await fetch(base + route, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(conversationId ? { 'X-Artis-Conversation-Id': conversationId } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(240000),
  });
  const text = await response.text();
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    throw new Error(`${route}: HTTP ${response.status}, non-JSON response`);
  }
  if (!response.ok) throw new Error(`${route}: HTTP ${response.status} ${result.code ?? ''} ${result.message ?? ''}`);
  return result;
};
try {
  const runtimes = await request('/v1/runtimes');
  const runtime = runtimes.runtimes.find((r) => r.available);
  if (!runtime) throw new Error('No available runtime.');
  report.authenticated = true;
  report.runtimeId = runtime.runtimeId;
  const { project } = await request('/v1/projects', {
    protocolVersion: 1,
    titleSource: 'user',
    title: `${report.mode} 真实沙箱创作验证`,
  });
  report.projectId = project.id;
  const { conversation } = await request(`/v1/projects/${project.id}/conversations`, {
    protocolVersion: 1,
    titleSource: 'user',
    title: '生成网页并同步画布',
  });
  conversationId = conversation.id;
  report.conversationId = conversationId;
  const opened = await request(`/v1/projects/${project.id}/code-workspaces/${conversationId}`, {});
  const state = await request(opened.connection.baseUrl + '/__artis/state');
  report.workspaceReady = state.workspaceId === opened.workspace.id;
  report.workspaceId = opened.workspace.id;
  report.runtimeStatus = state.status;
  console.log(
    JSON.stringify({
      phase: 'workspace',
      mode: report.mode,
      workspaceReady: report.workspaceReady,
      projectId: project.id,
      conversationId,
    }),
  );
  if (process.argv.includes('--agent')) {
    const canvas = await request(
      `/v1/projects/${project.id}/canvas`,
      { protocolVersion: 1, mutationId: `seed-${project.id}`, expectedVersion: 0, expectedHash: null, items: [] },
      'PUT',
    );
    const { run } = await request('/v1/runs', {
      protocolVersion: 1,
      projectId: project.id,
      conversationId,
      clientRequestId: `smoke-${project.id}`,
      message:
        '请制作一个极简的中文欢迎网页。只需写 output/welcome.html，包含标题“画布与沙箱已连接”和一句说明，再写 works/welcome.tsx，内容严格为 export default <Document id="welcome" src="output/welcome.html"/>; 不需要import，不要调用图像、视频或付费生成工具，不要修改平台工具与配置。完成后简短回复。',
      runtimeId: runtime.runtimeId,
      agentId: 'agent',
      task: { kind: 'agent' },
      runtimeModel: { reasoning: 'low' },
      canvasRevision: 0,
      canvasVersion: canvas.version,
      canvasContentHash: canvas.contentHash,
      canvasSnapshot: {
        protocolVersion: 1,
        canvasRevision: 0,
        snapshotId: `snapshot-${project.id}`,
        capturedAt: new Date().toISOString(),
        document: { elements: [] },
        selection: { selectedIds: [] },
        viewport: { zoom: 1, x: 0, y: 0 },
        capabilities: { commands: [], readOnly: false, maxCommands: 1 },
      },
    });
    report.runId = run.runId ?? run.id;
    const deadline = Date.now() + 600000;
    while (Date.now() < deadline) {
      const current = (await request(`/v1/runs/${report.runId}`)).run;
      report.runStatus = current.status;
      if (current.status === 'completed') {
        report.agentCompleted = true;
        break;
      }
      if (['failed', 'canceled', 'suspended'].includes(current.status)) {
        const events = await request(`/v1/runs/${report.runId}/history?after=0&all=true`);
        report.failureEvents = events.events.filter((e) => e.type === 'error' || e.type === 'end' || e.payload?.type === 'error');
        throw new Error(`Agent ended: ${current.status}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    if (!report.agentCompleted) throw new Error('Agent run timed out.');
    const saved = await request(`/v1/projects/${project.id}/canvas`);
    report.canvasUpdated = saved.items.some((item) => item.extension?.artisWorkspace?.workId === 'welcome');
    report.itemCount = saved.items.length;
    if (!report.canvasUpdated) throw new Error('Agent completed without the expected canvas work.');
    console.log(
      JSON.stringify({
        phase: 'completed',
        mode: report.mode,
        agentCompleted: true,
        canvasUpdated: true,
        projectId: project.id,
        conversationId,
      }),
    );
  }
} catch (error) {
  report.error = error.message;
  console.error(error.message);
  process.exitCode = 1;
  if (report.runId && !report.agentCompleted) {
    await request(`/v1/runs/${report.runId}/cancel`, {}).catch(() => {});
  }
} finally {
  report.finishedAt = new Date().toISOString();
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
}
