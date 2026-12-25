import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startConnect, stopConnect, redact } from '../../scripts/dev/acceptance-connect.mjs';
import { launchBrowser } from './browser.mjs';
import { appURL, option } from './options.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const web = appURL();
const runtimeId = option('agent');
const remote = option('url');
const tokenFile = option('token-file');
if (remote) {
  const target = new URL(remote);
  assert(['http:', 'https:'].includes(target.protocol) && target.origin === remote && ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) && tokenFile, 'Use a local test host and --token-file.');
  assert(['http:', 'https:'].includes(new URL(web).protocol) && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(web).hostname), 'Use a local test web build.');
}
const composer = process.argv.includes('--composer');
const replay = process.argv.includes('--replay');
assert(!composer || !replay, 'The composer check needs a real runtime.');
assert(replay || runtimeId, 'Choose a real local runtime with --agent, for example --agent codex.');
const output = option('out') ?? '/tmp/artis-plugin-agent';
const directory = await mkdtemp(path.join(tmpdir(), 'artis-sequence-'));
const processes = new Set();
const checks = {};
const report = { modelCalled: false };
let browser;
let page;
async function api(session, route, body, method = 'GET', headers = {}) {
  const response = await fetch(session.baseURL + route, {method, headers: { authorization: `Bearer ${session.token}`, origin: new URL(web).origin, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body)});
  assert(response.ok, route + ' ' + response.status);
  return response.json();
}

async function selectRuntime(page, session, runtimes, runtimeId) {
  assert(runtimes.some(runtime => runtime.runtimeId === runtimeId && runtime.available), `${runtimeId} is unavailable.`);
  await page.evaluate(({ namespace, runtimeId }) => {
    const key = `artis.preferences.v1:${namespace}`;
    const current = JSON.parse(localStorage.getItem(key) ?? '{"version":1}');
    localStorage.setItem(key, JSON.stringify({ ...current, runtimeId, runtimeModelByRuntime: { ...current.runtimeModelByRuntime, [runtimeId]: { reasoning: 'low' } } }));
  }, { namespace: session.namespace, runtimeId });
}

async function waitForRun(session, created, runtimeId, agent) {
  const { run } = await created.json();
  assert(created.ok(), 'Agent run could not start.');
  report.modelCalled = true;
  assert.equal(run.runtimeId, runtimeId);
  report[agent] = { runtimeId, runId: run.runId, conversationId: run.conversationId };
  console.log(JSON.stringify({ phase: 'agent-started', runId: run.runId, runtimeId }));
  const headers = { 'x-artis-conversation-id': run.conversationId };
  const deadline = Date.now() + Number(option('agent-timeout-ms') ?? 900000);
  while (Date.now() < deadline) {
    const state = (await api(session, `/v1/runs/${run.runId}`, undefined, 'GET', headers)).run;
    report[agent].status = state.status;
    if (['completed', 'failed', 'canceled', 'suspended'].includes(state.status)) break;
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  const events = (await api(session, `/v1/runs/${run.runId}/history?all=true`, undefined, 'GET', headers)).events;
  report[agent].errors = events.filter(event => event.type === 'error').map(event => event.payload);
  assert.equal(report[agent].status, 'completed', JSON.stringify(report[agent].errors));

  return { run, events };
}

try {
  await mkdir(output, {recursive:true});
  const ready = remote ? undefined : (await startConnect(root, web, directory, processes)).ready;
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'zh-CN', viewport: {width:1480,height:940},acceptDownloads:true });
  if (remote) {
    // The remote-agent test host is dedicated to this run. Only the local App origin gets the connection.
    await context.addInitScript(({ baseURL, token, origin }) => {
      if (location.origin === origin && window === window.top) {
        window.artisService = { baseURL, namespace: baseURL, getAccessToken: () => token, credentials: 'omit' };
      }
    }, { baseURL: remote, token: (await readFile(tokenFile, 'utf8')).trim(), origin: new URL(web).origin });
  }
  page = await context.newPage();
  page.setDefaultTimeout(16000);
  page.on('pageerror', error => console.error(redact(error.message.slice(0,200))));
  page.on('response', response => { if (response.url().includes('/renderer-checks/')) console.log('probe',response.request().method(),response.status()); });
  await page.goto(ready?.launchURL ?? web);
  const create = page.getByRole('button',{name:/新建项目|New project/i}).first();
  await create.waitFor();
  const session = await page.evaluate(async () => ({ baseURL: window.artisService.baseURL, token: await window.artisService.getAccessToken(), namespace: window.artisService.namespace }));
  if (!replay) await selectRuntime(page, session, (await api(session, '/v1/runtimes')).runtimes, runtimeId);
  await page.reload();
  await create.click();
  await page.locator('.app-shell canvas').first().waitFor();
  async function ask(prompt, phase) {
    const editor = page.getByRole('textbox', { name: /给.*消息|Message/i }).first();
    await editor.fill(prompt);
    const created = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname.endsWith('/v1/runs'));
    await editor.press('Enter');
    const { events } = await waitForRun(session, await created, runtimeId, phase);
    console.log(phase, events.filter(e => e.payload?.type === 'tool_use').map(e => e.payload.name).slice(-14));
    return events;
  }
  const file = path.join(output, composer ? 'meeting.artis-plugin.json' : 'sequence.artis-plugin.json');
  if (!replay) {
    const generated = await ask(composer
      ? '请创建一个可安装的会议待办插件，名称和输入模式名称都叫“会议速记”。安装后要在对话框里出现专属模式，带一个数字控件“最多条数”，默认 5，可选 1 到 10。使用者贴一段会议记录后，按原顺序仅输出所选条数的待办，每行保留原记录里的任务编号。请用 create-artis-plugin，交付一个带技能和输入模式的 .artis-plugin.json 下载卡片，不需要阅读器。只创建插件，无需安装。'
      : '请从零创建一个可以下载安装的 Artis 序列帧播放器组合插件，命名为 Frame Loop，同时提供制作序列帧的技能和画布阅读器。用一个自包含 JSON 文件保存每帧的绘制数据，支持循环播放、暂停、调速。显示当前帧号，给帧号元素添加 data-frame 属性且值随播放更新，便于验收。用中文按钮，样例用三帧小球。插件要支持设置页配置，user 的 autoplay 默认开启、loop 默认开启、speed 为数字默认 1，project 的 defaultFps 默认为 12 并允许 Agent 读取。生成时从插件设置快照读取 defaultFps 写入作品 JSON 根字段 fps，播放器根据作品 fps 与当前用户的 speed 播放。请使用 create-artis-plugin 的规范和 extension_package 交付，只生成一个插件下载卡，不安装、不创建其他作品、不调用生图。', 'create');
    if (!composer) assert(generated.some(event => event.payload?.type === 'plugin_check_request'), 'Missing renderer check');
    const card = page.locator('a.document-attachment-download').first();
    await card.waitFor();
    const downloaded = page.waitForEvent('download');
    await card.evaluate(link => link.click());
    const download = await downloaded;
    await download.saveAs(file);
  }
  const pkg = JSON.parse(await readFile(file,'utf8'));
  assert(pkg.contributes.skills.length && (composer ? pkg.contributes.composerMode : pkg.contributes.renderers.length));
  if (!replay) checks.createdAndDownloaded = true;
  const manager = await context.newPage();
  manager.setDefaultTimeout(12000);
  await manager.goto(new URL('?settings=plugins', web).href);
  if (replay) {
    await manager.getByRole('button',{name:'安装插件',exact:true}).click();
    await manager.getByRole('dialog').locator('input[type=file]').setInputFiles(file);
    await manager.locator('.plugin-review').getByRole('button',{name:'安装并启用'}).click();
  } else {
    await page.bringToFront();
    await page.locator('.work-package-button').first().click();
    await page.locator('.plugin-review').getByRole('button',{name:'安装并启用'}).click();
    await page.locator('.plugin-package[data-package-state="active"]').waitFor();
    await manager.evaluate(()=>window.dispatchEvent(new Event('focus')));
  }
  const toggle = manager.getByRole('switch',{name:pkg.name,exact:true});
  async function switchTo(enabled) {
    await toggle.click();
    await manager.waitForFunction(({name,enabled})=>[...document.querySelectorAll('[role=switch]')].some(el => el.getAttribute('aria-label') === name && el.getAttribute('aria-checked') === String(enabled)), {name:pkg.name,enabled});
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  }
  await manager.waitForFunction(name => [...document.querySelectorAll('[role=switch]')].some(el => el.getAttribute('aria-label') === name && el.getAttribute('aria-checked') === 'true'),pkg.name);
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  checks.installed = true;
  if (composer) {
    await page.bringToFront();
    await page.locator('.composer-agent-select .avatar-agent-trigger').click();
    await page.getByRole('menuitemradio', { name: /会议速记/ }).click();
    const limit = page.locator('.composer-plugin-controls').getByRole('spinbutton');

    assert.equal(await limit.inputValue(), '5');
    await limit.fill('2');
    const request = page.waitForRequest(req => req.method() === 'POST' && new URL(req.url()).pathname.endsWith('/v1/runs'));
    const events = await ask('会议记录：T101 整理设计稿。T102 核对预算。T103 通知同事。T104 预订会议室。', 'use');
    const preferences = (await request).postDataJSON().task.pluginPreferences['user-' + pkg.id];
    assert.deepEqual(Object.values(preferences), [2]);
    checks.selectedPreferences = true;
    const answer = events.filter(event => event.payload?.type === 'text_delta').map(event => event.payload.delta).join('');
    assert.match(answer, /T101[\s\S]*T102/);
    assert.doesNotMatch(answer, /T103|T104/);
    checks.agentRespectedLimit = true;
    await page.screenshot({path:path.join(output,'composer.png')});
  } else {
    assert(pkg.config.autoplay && pkg.config.speed && pkg.config.loop && pkg.config.defaultFps?.agent);
    const projectId = new URL(page.url()).searchParams.get('project');
    const pluginId = 'user-' + pkg.id;
    const configRoute = '/v1/plugins/' + pluginId + '/settings?projectId=' + projectId;
    const state = (await api(session, '/v1/plugin-settings?projectId=' + projectId))[pluginId];
    await api(session, configRoute, {identity:state.identity,project:{revision:state.project.revision,values:{defaultFps:8}}}, 'PUT');
    checks.defaultsConfigured = true;

    if (replay) {
      const projectId = new URL(page.url()).searchParams.get('project');
      const { conversations } = await api(session, `/v1/projects/${projectId}/conversations`);
      const route = `/v1/projects/${projectId}/code-workspaces/${conversations[0].id}`;
      const type = 'user-' + pkg.id + '.' + pkg.contributes.renderers[0].id;
      const files = [
        {path:'output/sequence.json',expectedHash:null,content:await readFile(path.join(output,'ball.json'),'utf8')},
        {path:'works/ball.tsx',expectedHash:null,content:`export default <Document id="ball" title="橙色小球弹跳" type="${type}" src="output/sequence.json" />;`},
      ];
      await api(session, route, {}, 'POST');
      await api(session, route + '/runtime/__artis/files', files, 'POST');
      await api(session, route + '/check', {}, 'POST');
      await api(session, route + '/accept', {submissionId:'playback'}, 'POST');
    } else {
      await ask('请用刚启用的 Frame Loop 插件的技能制作一张可以在画布播放的序列帧作品。做一个橙色小球弹跳的小动画，深蓝背景、淡色地面，至少八帧。只创建一张新作品，保持原插件包不变。不调用生图。','use');
      const project = new URL(page.url()).searchParams.get('project');
      const snapshot = await api(session, '/v1/projects/' + project + '/canvas');
      const work = snapshot.items.map(item => item.extension?.artisWorkspace).find(item => item?.viewType === 'user-' + pkg.id + '.' + pkg.contributes.renderers[0].id);
      const source = work?.resources.find(resource => resource.path === work.source);
      assert(source, 'The agent did not save a typed sequence.');
      const data = await api(session, '/v1/projects/' + project + '/resources/' + source.hash);
      await writeFile(path.join(output, 'ball.json'), JSON.stringify(data));
      assert.equal(data.fps, 8, 'Use the project default when creating a new sequence');
      checks.agentReadProjectConfig = true;
    }
    await page.bringToFront();
    const label = pkg.contributes.renderers[0].name;
    const frame = page.locator('iframe[title='+JSON.stringify(label)+']');
    const player = page.frameLocator('iframe[title='+JSON.stringify(label)+']');
    const counter = player.locator('[data-frame]').first();
    const current = () => counter.getAttribute('data-frame');
    await counter.waitFor();
    const bounds = await frame.first().boundingBox();
    await page.mouse.dblclick(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    const play = player.getByRole('button',{name:/播放|Play/i}).first();
    const pause = player.getByRole('button',{name:/暂停|Pause/i}).first();
    async function clickControl(button) {
      // The canvas scales the complete iframe. Convert its CSS pixels to the visible card coordinates.
      await button.waitFor();
      await button.evaluate(element => element.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
      const box = await frame.boundingBox();
      const [x, y] = await button.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return [(rect.x + rect.width / 2) / innerWidth, (rect.y + rect.height / 2) / innerHeight];
      });
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
    }
    if (await play.isVisible() && !await pause.isVisible()) await clickControl(play);
    async function verifyPlaying() {
      const seen = new Set();
      for(let i=0; i<30 && seen.size<3;i++) {seen.add(await current()); await page.waitForTimeout(110);}
      assert(seen.size >= 3, 'Frame index is not advancing.');
    }
    await verifyPlaying();
    await page.screenshot({path:path.join(output,replay ? 'replay.png' : 'playback.png')});
    await clickControl(pause);
    await play.waitFor({timeout:3000});
    const paused = await current();
    await page.waitForTimeout(650);
    assert.equal(await current(),paused);
    await clickControl(play);
    await verifyPlaying();
    checks.playPauseResume = true;
    const speed = player.getByRole('button', {name:'加速',exact:true});
    if (await speed.isVisible()) {
      const selector = player.getByRole('combobox', {name:'播放速度'});
      const before = await selector.inputValue();
      await clickControl(speed);
      assert.notEqual(await selector.inputValue(), before);
      checks.speed = true;
    }
    await page.keyboard.press('Escape');
    await switchTo(false);
    await counter.waitFor({state:'hidden'});
    await page.locator('.document-attachment-download').nth(replay ? 0 : 1).waitFor();
    await switchTo(true);
    await counter.waitFor();
    checks.disableRestore = true;
    await page.bringToFront();
    await page.locator('button.header-settings-button').click();
    await page.locator('[data-testid="settings-nav-plugins"]').click();
    const gear = page.locator('[data-plugin-settings="'+pluginId+'"]');
    await gear.click();
    const form = page.locator('.plugin-config');
    const autoplay = form.getByRole('switch', {name:pkg.config.autoplay.title});
    await autoplay.waitFor();
    await page.locator('.settings-panel').screenshot({path:path.join(output,'config.png')});
    if (await autoplay.getAttribute('aria-checked') === 'true') await autoplay.click();
    await form.getByLabel(pkg.config.defaultFps.title).fill('16');
    await form.locator('button[type=submit]').click();
    await form.waitFor({state:'hidden'});
    await page.keyboard.press('Escape');
    await play.waitFor();
    const still = await current();
    await page.waitForTimeout(750);
    assert.equal(await current(),still,'The card should use the updated autoplay preference');
    assert.equal((await api(session, '/v1/plugin-settings?projectId=' + projectId))[pluginId].project.values.defaultFps,16);
    assert.equal(JSON.parse(await readFile(path.join(output,'ball.json'),'utf8')).fps,8);
    checks.liveAutoplayAndProjectDefaults = true;
  }

  const summary = { passed: true, checks, runtimeId, modelCalled: report.modelCalled, service: remote ? 'backend' : 'connect' };
  await writeFile(path.join(output, 'report.json'), JSON.stringify(summary,null,2)+'\n');
  console.log(JSON.stringify(summary));
} catch (error) {
  console.error(checks, redact(error.stack ?? error).slice(0,1200));
  await page?.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});
  process.exitCode = 1;
} finally {
  await browser?.close();
  for(const child of processes) await stopConnect(child, processes);
  await rm(directory, {recursive:true,force:true});
}
