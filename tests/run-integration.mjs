import {spawn} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
const dir=mkdtempSync(join(tmpdir(),"syncdrop-test-"));
const port=process.env.TEST_PORT||"3210";
const env={...process.env,NEXT_PUBLIC_SUPABASE_URL:"",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"",SUPABASE_SERVICE_ROLE_KEY:"",SYNCDROP_DATA_DIR:dir,NEXT_TELEMETRY_DISABLED:"1"};
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port",port],{env,stdio:"inherit"});
try {
 let ready=false;for(let i=0;i<60;i++){try{if((await fetch("http://127.0.0.1:"+port)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,500))}
 if(!ready)throw new Error("Test server did not start");
 const test=spawn(process.execPath,["tests/integration.mjs"],{env:{...env,TEST_BASE_URL:"http://127.0.0.1:"+port},stdio:"inherit"});
 const code=await new Promise(r=>test.on("exit",r));if(code!==0)process.exitCode=1;
} finally{server.kill();rmSync(dir,{recursive:true,force:true})}
