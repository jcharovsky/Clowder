#!/usr/bin/env node
import {callLinearTool} from '../../scripts/linear-mcp.mjs';
try{
 const result=await callLinearTool({tool:'list_teams',arguments:{limit:1}});
 const data=JSON.parse(result.content[0].text);
 if(!Array.isArray(data.teams))throw Error('malformed team response');
 process.stdout.write(JSON.stringify({ok:true,probe:'list_teams'})+'\n');
}catch{
 process.stderr.write('Official Linear MCP authentication/protocol smoke failed. Run codex mcp login linear and verify the installed app-server protocol.\n');
 process.exitCode=1;
}
