from pathlib import Path
import xml.etree.ElementTree as E,uuid,hashlib,subprocess
import sys,os,shutil,zipfile,tempfile
from prepare import prepare
base=Path(__file__).resolve().parent
if sys.version_info[:2]!=(3,13) or sys.platform!='win32' or sys.maxsize<2**32:
 raise SystemExit("Use CPython 3.13 x64 on Windows")
prepare()
wix=Path(os.environ['WIX_BIN']).resolve()
scratch=tempfile.TemporaryDirectory()
root=Path(scratch.name)
pc=out=root/'cutpc'
def copy(a,b):
 b.parent.mkdir(parents=True,exist_ok=True)
 shutil.copy2(a,b)
def tree(a,b,ignore=()):
 shutil.copytree(a,b,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__','*.pyc','*.log','.git',*ignore))
py=Path(sys.base_prefix)
for name in ['python.exe','pythonw.exe','python313.dll','python3.dll','LICENSE.txt','vcruntime140.dll','vcruntime140_1.dll']:
 copy(py/name,out/'runtime'/name)
for file in (py/'DLLs').iterdir():
 if file.suffix in ('.dll','.pyd') and not file.name.startswith(('_test','_tk','tcl','tk','_ctypes_test')):
  copy(file,out/'runtime'/file.name)
with zipfile.ZipFile(out/'runtime/python313.zip','w',zipfile.ZIP_DEFLATED) as z:
 for f in (py/'Lib').rglob('*.py'):
  rel=f.relative_to(py/'Lib')
  if not set(rel.parts)&{'test','tests','site-packages','idlelib','tkinter','ensurepip','venv','turtledemo'}:
   z.write(f,rel)
(out/'runtime/python313._pth').write_text('python313.zip\n.\n..\n\n',encoding='ascii')

for f in ['app/index.html','app/style.css','app/studio.js','app/ranges.js','app/ncm.js','app/encode-worker.js',
          'app/ffmpeg/ffmpeg-core.js','app/ffmpeg/ffmpeg-core.wasm','salon.ico','serve.py']:
 copy(base/f,out/f)

def gen(tag,parent,**kw):return E.SubElement(parent,tag,kw)
def uid(txt):return str(uuid.uuid5(uuid.NAMESPACE_URL,'net.liye.cut.release/'+txt))
w=E.Element("Wix",xmlns="http://schemas.microsoft.com/wix/2006/wi")
p=gen("Product",w,Id="*",Name="利叶剪音",Language="2052",Codepage="936",Version="2.1.0",Manufacturer="利叶剪音",UpgradeCode=uid('upgrade'))
gen("Package",p,InstallerVersion="500",Compressed="yes",InstallScope="perUser",InstallPrivileges="limited",Platform="x64",SummaryCodepage="936")
gen("MajorUpgrade",p,DowngradeErrorMessage="此电脑已安装更新版本。")
gen("MediaTemplate",p,EmbedCab="yes",CompressionLevel="medium")
gen('Icon',p,Id='Cut.ico',SourceFile=str(pc/'salon.ico'))
gen('Property',p,Id='ARPPRODUCTICON',Value='Cut.ico')
gen('Property',p,Id='ARPNOMODIFY',Value='1')
target=gen('Directory',p,Id='TARGETDIR',Name='SourceDir')
gen('Directory',target,Id='DesktopFolder')
gen('Directory',target,Id='ProgramMenuFolder')
location=gen('Directory',gen('Directory',target,Id='LocalAppDataFolder'),Id='INSTALLDIR',Name='LiyeCut')
feature=gen('Feature',p,Id='Main',Title='利叶剪音',Level='1')
def ident(path):return hashlib.sha256(str(path.relative_to(pc)).encode()).hexdigest()[:24]
def component(parent,key):
 c=gen('Component',parent,Id='C'+key,Guid=uid(key),Win64='yes')
 gen('ComponentRef',feature,Id='C'+key)
 gen('RegistryValue',c,Root='HKCU',Key='Software\\LiyeCut\\Install',Name=key,Type='integer',Value='1',KeyPath='yes')
 return c
def walk(d,parent):
 c=component(parent,ident(d))
 gen('RemoveFolder',c,Id='R'+ident(d),On='uninstall')
 for x in sorted(d.iterdir()):
  if x.name.startswith('.') or x.name=='__pycache__':continue
  if x.is_dir():
   walk(x,gen('Directory',parent,Id='D'+ident(x),Name=x.name))
  elif x.suffix not in ['.pyc','.log','.pem']:
   gen('File',c,Id='F'+ident(x),Source=str(x),Name=x.name)
walk(pc,location)
c=component(location,'links')
for key,where,label,exe,args in [
 ('desktop','DesktopFolder','利叶剪音','runtime/pythonw.exe','-B "[INSTALLDIR]serve.py"'),
 ('start','ProgramMenuFolder','利叶剪音','runtime/pythonw.exe','-B "[INSTALLDIR]serve.py"')]:
 gen('Shortcut',c,Id=key,Directory=where,Name=label,WorkingDirectory='INSTALLDIR',Target='[#F'+ident(pc/exe)+']',Arguments=args,Icon='Cut.ico')
E.ElementTree(w).write(root/'Cut.wxs',encoding='utf-8',xml_declaration=True)
subprocess.run([wix/'candle.exe','-nologo','-arch','x64','Cut.wxs'],cwd=root,check=True)
subprocess.run([wix/'light.exe','-nologo','-sval','-spdb','-o',str(base/'LiyeCut-2.1.0-Windows-x64.msi'),'Cut.wixobj'],cwd=root,check=True)
