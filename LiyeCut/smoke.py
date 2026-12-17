import sys,os,wave,math,struct
import tempfile
from pathlib import Path
if len(sys.argv)>1:sys.path.insert(0,sys.argv[1])
from playwright.sync_api import sync_playwright
import serve
s=serve.start()
tmp=tempfile.TemporaryDirectory()
os.chdir(tmp.name)
for i,name in enumerate(['Piano','Strings']):
 with wave.open(name+'.wav','wb') as w:
  w.setparams((1,2,44100,0,'NONE','NONE'))
  w.writeframes(b''.join(struct.pack('<h',int(10000*math.sin(t*(i+1)*.04)*(.6+.4*math.sin(t*.0002)))) for t in range(44100*6)))
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='msedge',headless=True,args=['--mute-audio'])
 p=browser.new_page(viewport={'width':1140,'height':805})
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.add_init_script("window.showSaveFilePicker=undefined")
 p.goto('http://'+s.addr+'/')
 p.set_default_timeout(8000)
 p.set_input_files('#file',['Piano.wav','Strings.wav'])
 p.wait_for_function('!busy')
 ev=p.evaluate
 print(errors,ev('[N,bank.length,clips.length]'))
 p.keyboard.press('ArrowRight');assert ev('pos')==1
 p.keyboard.press('ArrowLeft');assert ev('pos')==0
 p.click('#play');p.wait_for_timeout(250);p.click('#play');assert ev('pos')>.1
 p.click('#start')
 p.locator('#items button').first.drag_to(p.locator('.line').nth(2),target_position={'x':240,'y':30})
 print('drop',ev('clips.length'));assert ev('clips.length')==3
 p.click('#undo')
 p.locator('.track button').first.click()
 assert ev('tracks[0].mute')
 print('mix',ev("async()=>{let m=await mix(0,1,48000);return [m.length,m.getChannelData(0)[15]]}"))
 p.locator('.track button').first.click()
 def drag(node,x,y,dx,dy):
  box=p.locator(node).first.bounding_box()
  p.mouse.move(box['x']+x,box['y']+y);p.mouse.down();p.mouse.move(box['x']+dx,box['y']+dy,steps=6);p.mouse.up()
 drag('.clip',120,30,250,110)
 assert ev('clips[0].row')==1
 p.click('#cross')
 print('cross',ev('clips'))
 p.click('#undo')
 p.click('#undo')
 p.locator('#items button').first.drag_to(p.locator('.line').nth(2),target_position={'x':240,'y':30})
 p.keyboard.press('ArrowRight')
 p.screenshot(path='mix.png',full_page=True)
 p.keyboard.press('c')
 p.locator('.clip').first.click(position={'x':230,'y':30})
 assert ev('clips.length')==4
 p.keyboard.press('v');p.click('#undo')
 p.click('#undo')
 p.keyboard.press('i');p.keyboard.press('ArrowRight');p.keyboard.press('o')
 assert abs(ev('b-a')-1)<.001
 p.click('#clear')
 drag('#ruler',50,10,300,10)
 assert ev('b>a')
 p.select_option('#scope','range')
 dur=ev('b-a')
 for fmt in ['wav','mp3','flac','project']:
  if fmt!='project':p.select_option('#format',fmt)
  with p.expect_download(timeout=30000) as d:p.click('#store' if fmt=='project' else '#save')
  f=d.value.path();print(fmt,f.stat().st_size,f.read_bytes()[:4])
  if fmt=='wav':
   with wave.open(str(f)) as w:assert abs(w.getnframes()/w.getframerate()-dur)<.001
  if fmt=='mp3':
   mp3='roundtrip.mp3';d.value.save_as(mp3)
  if fmt=='project':
   p.set_input_files('#session',f);p.wait_for_function('!busy');print(p.inner_text('#msg'));assert ev('clips.length===2&&pos===0&&past.length===0')
 p.set_input_files('#file',mp3)
 p.wait_for_function('!busy')
 assert ev('bank[2].fmt==="mp3"&&bank[2].audio.duration>1')
 print('MP3 reimport OK')
 import zipfile
 def save(button='#save'):
  with p.expect_download(timeout=20000) as d:p.click(button)
  return d.value.path()
 def enter(field,value):
  p.fill('#'+field,value);p.press('#'+field,'Enter')
 p.click('#clear')
 enter('time','00:01.250');assert ev('pos')==1.25
 p.keyboard.press('Shift+ArrowRight');assert ev('pos')==6
 enter('inTime','0.25');enter('outTime','1.75')
 p.keyboard.press('m')
 assert ev('[a,b,marks.length]')==[.25,1.75,1],ev('[a,b,marks]')
 enter('inTime','3');enter('outTime','5')
 p.click('#remember')
 assert ev('marks.length')==2
 p.locator('.mark input').first.fill('序曲')
 p.locator('.mark input').first.press('Enter')
 p.locator('[aria-label=上移]').last.click()
 assert ev('marks[0].l')==3
 p.click('#inverse')
 assert ev('marks.length')==3
 p.click('#undo')
 assert ev('marks.length')==2
 p.select_option('#scope','batch');p.select_option('#format','wav')
 if os.environ.get('CUT_SCREEN'):
  p.screenshot(path=os.environ['CUT_SCREEN'],full_page=True)
 with zipfile.ZipFile(save()) as z:
  assert z.testzip() is None
  assert len(z.namelist())==2 and '序曲' in z.namelist()[1],z.namelist()
  for f,dur in zip(z.namelist(),[2,1.5]):
   with wave.open(z.open(f)) as w:assert w.getnframes()==48000*dur
 print('ZIP verified')
 p.locator('[aria-label=定位选段]').first.click()
 assert ev('[a,b]')==[3,5]
 p.locator('[aria-label=试听选段]').first.click()
 p.wait_for_timeout(180)
 assert ev('playing&&pos>3')
 p.click('#play')
 drag('#region i',4,10,24,10)
 assert ev('3<a<4')
 p.locator('[aria-label=定位选段]').first.click()
 p.locator('#ruler').hover()
 p.keyboard.down('Control');p.mouse.wheel(0,-120);p.keyboard.up('Control')
 p.wait_for_function('zoom===2');p.click('#fit')
 assert ev('zoom===1')
 p.select_option('#scope','join')
 with wave.open(str(save())) as w:assert w.getnframes()==48000*3.5
 project=save('#store')
 p.set_input_files('#session',project);p.wait_for_function('!busy')
 assert ev('marks.length===2 && marks[1].name==="序曲"')
 ev("selected=clips.at(-1).id; a=b=0;render()")
 start=ev('active().t')
 enter('inTime',str(start+.2));enter('outTime',str(start+1.1))
 p.select_option('#scope','range');p.select_option('#format','copy')
 out=save().read_bytes()
 assert len(out)>15000 and out[5000:15000] in Path(mp3).read_bytes()
 print('MP3 source frames verified')
 assert not errors, errors

 browser.close()
s.shutdown()
os.chdir(Path(__file__).parent)
tmp.cleanup()
