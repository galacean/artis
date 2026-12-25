import { writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function writeAgyFixture (directory: string, onPrompt: string) {
  const recordPath = path.join(directory, 'requests.jsonl');
  const executablePath = path.join(directory, 'fake agy.mjs');

  await writeFile(executablePath, `#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { appendFileSync } from 'node:fs';
import assert from 'node:assert/strict';
if (process.env.ARTIS_FAKE_PROBES) appendFileSync(process.env.ARTIS_FAKE_PROBES, process.argv.slice(2).join(' ')+'\\n');
if (process.argv[2] === '--version') { console.log('1.5.28'); process.exit(0); }
if (process.argv.slice(2).join(' ') === 'acp --help') { console.log('Usage: agy acp --sandbox'); process.exit(0); }
if (process.argv[2] === 'models') { console.log('gemini-test\\tGemini Test'); process.exit(0); }
if (process.argv[2] !== 'acp' || !process.argv.includes('--sandbox')) process.exit(42);
const send = message => process.stdout.write(JSON.stringify({jsonrpc:'2.0', ...message})+'\\n');
const reply = (message, result) => send({id:message.id,result});
const update = value => send({method:'session/update',params:{sessionId:'session-agy',update:value}});
const respond = text => update({sessionUpdate:'agent_message_chunk',content:{type:'text',text}});
const calls = new Map();
const ask = (method, params) => new Promise(resolve => { calls.set('permission',resolve); send({id:'permission',method,params}); });
let mcpServer;
let promptTurn = 0;
let hostCallId = 100;
const host = async (method, params) => {
 const result = await fetch(mcpServer.url,{method:'POST',headers:{'content-type':'application/json',...Object.fromEntries(mcpServer.headers.map(h=>[h.name,h.value]))},body:JSON.stringify({jsonrpc:'2.0',id:++hostCallId,method,params})});
 const body = await result.json();
 if (!result.ok) throw new Error('MCP HTTP '+result.status+': '+JSON.stringify(body));
 return body.result;
};
const callTool = async (name, args={}) => JSON.parse((await host('tools/call',{name,arguments:args})).content[0].text);
createInterface({input:process.stdin}).on('line', async line => {
 const message = JSON.parse(line);
 if(process.env.ARTIS_FAKE_RECORD) appendFileSync(process.env.ARTIS_FAKE_RECORD,JSON.stringify({message,pid:process.pid,cwd:process.cwd(),toolToken:process.env.ARTIS_TOOL_TOKEN})+'\\n');
 if (!message.method) { calls.get(message.id)?.(message.result); return; }
 if (message.method === 'initialize') reply(message,{protocolVersion:1,agentCapabilities:{mcpCapabilities:{http:true},...(process.env.ARTIS_FAKE_RESUME==='load'?{loadSession:true}:process.env.ARTIS_FAKE_RESUME?{sessionCapabilities:{resume:{}}}:{})}});
 else if (message.method === 'session/new') { mcpServer=message.params.mcpServers[0]; reply(message,{sessionId:'session-agy',configOptions:[{id:'thought_level',category:'thought_level',options:[{value:'high'}]}]}); }
 else if (message.method === 'session/resume' || message.method === 'session/load') {
  if (process.env.ARTIS_FAKE_RESUME==='missing') { send({id:message.id,error:{code:-32000,message:'session not found'}}); return; }
  mcpServer=message.params.mcpServers[0]; respond('replayed'); reply(message,{});
 }
 else if (message.method === 'session/set_model' || message.method === 'session/set_config_option') reply(message,{});
 else if (message.method === 'session/prompt') {
  promptTurn += 1;
  try { ${onPrompt} } catch(error) { send({id:message.id,error:{code:-32000,message:error.message}}); }
 }
});
`, { mode: 0o700 });

  return { executablePath, recordPath };
}
