"""Build a private, local 1125 morph pack from a lawfully available source client.
No original client data is checked into the public repository.
Usage: python scripts/build-darkelf-override.py <client.zip | folder_with_spr> <output.json>
Requires Pillow. """
import ast, base64, io, json, struct, sys, zipfile
from pathlib import Path
from PIL import Image
src=Path(sys.argv[1]); dest=Path(sys.argv[2])
source=Path(__file__).with_name('build_real_assets.py').read_text(encoding='utf8')
tree=ast.parse(source)
# Reuse this project's decoder functions without executing the old build script.
fns=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name in ('rgb555','decode_spr')]
scope={'struct':struct,'Image':Image}
exec(compile(ast.Module(body=fns,type_ignores=[]),str(src), 'exec'),scope)
decode=scope['decode_spr']
needed=[f'1125-{i}.spr' for i in range(32)]
files={}
if src.is_dir():
 for n in needed: files[n]=(src/n).read_bytes()
else:
 with zipfile.ZipFile(src) as z:
  names={Path(n).name.lower():n for n in z.namelist()}
  raw=z.read(names['sprite.idx']);count=struct.unpack_from('<I',raw)[0];idx={}
  for i in range(count):
   off,n,sz=struct.unpack_from('<I20sI',raw,4+i*28);idx[n.split(b'\0',1)[0].decode('cp949',errors='replace').lower()]=(off,sz)
  with z.open(names['sprite.pak']) as pak:
   for n in sorted(needed,key=lambda n:idx[n][0]):
    off,sz=idx[n];pak.seek(off);files[n]=pak.read(sz)
frames=[]
for group,start,limit in [('w',0,4),('a',8,8),('i',24,7)]:
 for d in range(8):
  data=files[f'1125-{start+d}.spr']
  if data[0]<limit:raise ValueError('Incomplete animation')
  for i in range(limit):
   im=decode(data,i)
   if not im:raise ValueError(f'Invalid animation {group}/{d}/{i}')
   ax,ay=im.info.get('anchor',(im.width//2,im.height-4))
   frames.append((f'darkelf_{d}_{group}{i}',im,ax,ay))
cw=max(im.width for _,im,_,_ in frames)+2
ch=max(im.height for _,im,_,_ in frames)+2
atlas=Image.new('RGBA',(cw*8,ch*((len(frames)+7)//8)),(0,0,0,0));coords={}
for i,(key,im,ax,ay) in enumerate(frames):
 x=(i%8)*cw;y=(i//8)*ch;atlas.paste(im,(x,y));coords[key]=[x,y,im.width,im.height,ax,ay]
buf=io.BytesIO();atlas.save(buf,format='PNG',optimize=True)
out={'schema':1,'spriteId':1125,'width':atlas.width,'height':atlas.height,'png':'data:image/png;base64,'+base64.b64encode(buf.getvalue()).decode(),'coords':coords}
dest.write_text(json.dumps(out,separators=(',',':')),encoding='utf8');print(f'{len(frames)} frames, {dest.stat().st_size} bytes')
