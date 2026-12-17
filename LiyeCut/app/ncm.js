"use strict";

// NCM format reference: https://github.com/taurusxin/ncmdump
async function decodeNcm(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const matches = (data, prefix) => [...prefix].every((c,i) => data[i] === c.charCodeAt(0));
  if (!matches(bytes, "CTENFDAM")) throw Error("文件头不匹配，请选择网易云下载的 NCM 文件。");
  const size = view.getUint32(10,true);
  if (!size || size > 4096 || size % 16) throw Error("不支持这个版本的 NCM 文件。");
  const encrypted = Uint8Array.from(bytes.subarray(14,14+size), x => x ^ 100);
  const aes = await crypto.subtle.importKey("raw",new TextEncoder().encode("hzHRAmso5kInbaxW"),"AES-CBC",false,["encrypt","decrypt"]);
  // Web Crypto only exposes padded CBC. Append a padding block and undo chaining.
  const padded = new Uint8Array(size+16);
  padded.set(encrypted);
  const pad = await crypto.subtle.encrypt({name:"AES-CBC",iv:encrypted.slice(-16)},aes,new Uint8Array());
  padded.set(new Uint8Array(pad),size);
  const plain = new Uint8Array(await crypto.subtle.decrypt({name:"AES-CBC",iv:new Uint8Array(16)},aes,padded));
  for (let i=16;i<size;i++) plain[i] ^= encrypted[i-16];
  const n = plain[size-1];
  if (!matches(plain,"neteasecloudmusic") || !n || n>16 || size-n<=17 || plain.slice(-n).some(x=>x!==n))
    throw Error("无法读取音频密钥，文件可能损坏或版本不兼容。");
  const seed = plain.subarray(17,size-n);
  const box = Uint8Array.from({length:256},(_,i)=>i);
  for (let i=0,j=0;i<256;i++) {
    j = (j+box[i]+seed[i%seed.length]) & 255;
    [box[i],box[j]] = [box[j],box[i]];
  }
  const mask = box.map((_,i)=>{
    const k = (i+1)&255;
    return box[(box[k]+box[(k+box[k])&255])&255];
  });
  const meta = 14+size;
  const cover = meta+4+view.getUint32(meta,true)+5;
  const audio = bytes.subarray(cover+8+view.getUint32(cover,true));
  if (audio.length<42) throw Error("音频数据不完整。");
  for (let i=0;i<audio.length;i++) audio[i] ^= mask[i&255];
  if (matches(audio,"fLaC")) return {audio,format:"flac"};
  if (matches(audio,"ID3") || (audio[0]===255 && (audio[1]&230)===226)) return {audio,format:"mp3"};
  throw Error("未识别到 FLAC 或 MP3 音频。");
}


