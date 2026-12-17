"use strict";
// @ffmpeg/core 0.12.10 (GPL-2.0-or-later), https://github.com/ffmpegwasm/ffmpeg.wasm
importScripts("ffmpeg/ffmpeg-core.js");
self.onmessage = async ({data:{source,format,target,cut}}) => {
  try {
    const codecs = {
      mp3:["-c:a","libmp3lame","-b:a","320k"],
      wav:["-c:a","pcm_s24le"],
      flac:["-c:a","flac","-compression_level","5"]
    };
    const response = await fetch("ffmpeg/ffmpeg-core.wasm");
    if (!response.ok) throw Error();
    const ff = await createFFmpegCore({wasmBinary:await response.arrayBuffer()});
    const input = "in."+format, output = "out."+target;
    ff.FS.writeFile(input,new Uint8Array(await source.arrayBuffer()),{canOwn:true});
    let last = -1;
    ff.setProgress(({progress})=>{
      const pct = Math.min(99,Math.floor(progress*100));
      if (pct>last) self.postMessage({pct:last=pct});
    });
    const flags=cut?["-ss",String(cut.start),"-t",String(cut.duration),"-c:a","copy","-map_metadata","-1"]:codecs[target];
    if (ff.exec("-v","error","-i",input,"-map","0:a:0",...flags,output)!==0) throw Error();
    const bytes = ff.FS.readFile(output);
    if (!bytes.length) throw Error();
    self.postMessage({bytes},[bytes.buffer]);
  } catch { self.postMessage({failed:true}); }
};
