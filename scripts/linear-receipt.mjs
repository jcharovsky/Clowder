import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const helper=fileURLToPath(new URL('./receipt-publication.py',import.meta.url));
function invoke(request) {
 return new Promise((resolve,reject)=>{
  const child=spawn('python3',[helper],{stdio:['pipe','pipe','pipe']});
  let output='',error='';
  child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
  child.stdout.on('data',chunk=>output+=chunk);child.stderr.on('data',chunk=>error+=chunk);
  child.on('error',()=>reject(new Error('receipt publication requires Python 3.11+ with POSIX dir_fd support')));
  child.stdin.on('error',()=>{});
  child.on('close',code=>{if(code!==0)reject(new Error(error.trim()||'receipt publication failed'));else {try{resolve(JSON.parse(output));}catch{reject(new Error('invalid receipt publisher response'));}}});
  child.stdin.end(JSON.stringify(request));
 });
}
export const prepareReceipt=(repo,path)=>invoke({operation:'prepare',repo,path});
export const publishReceipt=(binding,value)=>invoke({operation:'publish',binding,content:JSON.stringify(value)+'\n'});
