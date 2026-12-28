export const MAX_FILE = 5 * 1024 * 1024;
export const MAX_TOTAL = 25 * 1024 * 1024;
export const TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"];
export const LANGUAGES = ["plaintext","javascript","typescript","python","c","cpp","java","html","css","sql","json","markdown"];
export const TTL = 24 * 60 * 60 * 1000;
export const ROOM_PATTERN = /^[a-z0-9][a-z0-9_-]{2,79}$/;
export const RESERVED = ["api","admin","login","favicon.ico","robots.txt","sitemap.xml"];
export type Attachment = {id:string;room_id:string;file_name:string;file_type:string;file_size:number;file_path:string;uploaded_by:string;created_at:string;state:"pending"|"ready"|"deleted"};
export type Room = {id:string;content:string;language:string;revision:number;expires_at:string;updated_at:string;files:Attachment[];online:number;me:string};
export function validRoom(id:string){return ROOM_PATTERN.test(id)&&!RESERVED.includes(id);}
export function validFile(name:string,type:string,size:number){return name.length>0&&name.length<=200&&TYPES.includes(type)&&Number.isInteger(size)&&size>0&&size<=MAX_FILE;}
export function fileSize(n:number){return n>=1048576?(n/1048576).toFixed(1)+" MiB":Math.max(1,Math.round(n/1024))+" KiB";}
export function validSignature(bytes:Uint8Array,type:string){
 const starts=(prefix:number[],offset=0)=>prefix.every((v,i)=>bytes[i+offset]===v);
 switch(type){
  case "image/png":return starts([137,80,78,71,13,10,26,10]);
  case "image/jpeg":return starts([255,216,255]);
  case "image/webp":return starts([82,73,70,70])&&starts([87,69,66,80],8);
  case "application/pdf":return starts([37,80,68,70,45]);
  default:return false;
 }
}
