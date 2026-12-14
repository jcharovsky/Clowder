#!/usr/bin/env node
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import YAML from 'yaml';
import {LinearAdapter,readPlain} from './linear-adapter.mjs';
const run=promisify(execFile);
export async function checkLinearHealth({repo,config,runCommand=run,callTool}) {
 if(config?.['mcp-server']!=='linear'||config?.['mcp-endpoint']!=='https://mcp.linear.app/mcp'||config?.integration!=='mcp')throw Error('Select linear.integration=mcp and the official linear MCP server endpoint https://mcp.linear.app/mcp.');
 if(config.user===undefined&&(config['milestone-policy']!==undefined||config.hierarchy!==undefined))throw Error('Linear configuration needs migration: set linear.user to an active human member before managed writes.');
 let server;
 try {server=JSON.parse((await runCommand('codex',['mcp','get','linear','--json'],{cwd:repo,maxBuffer:1048576})).stdout);}catch {throw Error('Linear MCP configuration is unavailable. Run codex mcp add linear --url https://mcp.linear.app/mcp, then codex mcp login linear.');}
 if(server.name!=='linear'||server.enabled!==true||server.transport?.type!=='streamable_http'||server.transport.url!==config['mcp-endpoint'])throw Error('Configured linear server must be enabled and use https://mcp.linear.app/mcp with streamable HTTP. Inspect codex mcp get linear.');
 const adapter=new LinearAdapter({repo,config,callTool});
 let scope;
 try {scope=await adapter.discoverScope();}catch(error){throw Error(`Linear metadata validation failed: ${error.message}. Authenticate with codex mcp login linear. Verify the installed Codex experimental app-server protocol, project/team access, seven exact workflow states, and active dedicated phase/type label groups with active required children in Linear settings. Retired or archived managed labels are unusable, and Clowder never restores or provisions them.`);}
 if(!scope.milestones.length&&config?.['milestone-policy']!=='optional')throw Error('Configured Linear project has no Epic milestone. Use milestone-policy=optional for a project that intentionally has no milestone, or configure one before managed writes.');
 return {ok:true,provider:'linear',project:scope.project.id,team:scope.team.id,user:scope.user?.id??null,milestones:scope.milestones.map(m=>m.id)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try {
  const args=process.argv.slice(2);if(args.length!==2||args[0]!=='--repo')throw Error('Usage: linear-health.mjs --repo PATH');
  const repo=await fs.realpath(args[1]);const c=YAML.parse(await readPlain(path.join(repo,'.clowder/project.yaml')));
  if(c.tracker?.provider!=='linear'||c.jira)throw Error('Select exactly one Linear provider.');
  process.stdout.write(JSON.stringify(await checkLinearHealth({repo,config:c.linear}))+'\n');
 }catch(error){process.stderr.write(`clowder: ${error.message}\n`);process.exitCode=1;}
}
