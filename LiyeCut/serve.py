import os,time,webbrowser,subprocess,threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def do_GET(self):
  if self.headers.get('Host')!=self.server.addr or self.headers.get('Sec-Fetch-Site')=='cross-site':
   return self.send_error(403)
  if self.path=='/alive':
   self.server.last=time.monotonic()
   self.send_response(204);self.end_headers();return
  return super().do_GET()
 def list_directory(self,path):self.send_error(404)
 def end_headers(self):
  self.send_header('X-Frame-Options','DENY')
  self.send_header('Cache-Control','no-store')
  super().end_headers()
def start():
 s=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(Path(__file__).parent/'app')))
 s.addr='127.0.0.1:'+str(s.server_port)
 s.last=time.monotonic()
 threading.Thread(target=s.serve_forever,daemon=True).start()
 return s
if __name__=='__main__':
 s=start()
 url='http://'+s.addr+'/'
 for env in ['ProgramFiles(x86)','ProgramFiles','LocalAppData']:
  edge=Path(os.getenv(env,'.'))/'Microsoft/Edge/Application/msedge.exe'
  if edge.exists():
   subprocess.Popen([str(edge),'--app='+url,'--window-size=1150,820','--no-first-run'],creationflags=subprocess.CREATE_NO_WINDOW)
   break
 else:webbrowser.open(url)
 while time.monotonic()-s.last<180:time.sleep(10)
 s.shutdown()
