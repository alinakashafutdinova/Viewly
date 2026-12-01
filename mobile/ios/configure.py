import os, urllib.parse, pathlib, json, shutil
origin=os.environ.get('VIEWLY_MOBILE_ORIGIN') or 'https://viewly.invalid'
u=urllib.parse.urlsplit(origin)
if u.scheme!='https' or not u.hostname or u.username or u.password or u.path not in ('','/') or u.query or u.fragment:
    raise SystemExit('VIEWLY_MOBILE_ORIGIN must be an HTTPS origin')
p=pathlib.Path(__file__).parent
(p/'Generated').mkdir(exist_ok=True)
(p/'Generated'/'Viewly.xcconfig').write_text('VIEWLY_ORIGIN = https:/$()/'+u.netloc+'\nVIEWLY_HOST = '+u.hostname+'\n')
# Generate a 1024px RGB icon with standard Python only.
import struct,zlib
n=1024
polygon=[(220,270),(392,270),(538,604),(652,388),(808,388),(536,814)]
def inside(x,y):
    v=False
    for i,(a,b) in enumerate(polygon):
        c,d=polygon[i-1]
        if (b>y)!=(d>y) and x<(c-a)*(y-b)/(d-b)+a: v=not v
    return v
raw=bytearray()
for y in range(n):
    raw.append(0)
    for x in range(n):
        raw.extend((161,207,181) if (x-720)**2+(y-278)**2<=68**2 else (200,183,253) if inside(x,y) else (40,33,57))
def chunk(t,d): return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
folder=p/'Sources'/'Assets.xcassets'/'AppIcon.appiconset';folder.mkdir(parents=True,exist_ok=True)
(folder/'icon.png').write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',n,n,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b''))
(folder/'Contents.json').write_text(json.dumps({'images':[{'filename':'icon.png','idiom':'universal','platform':'ios','size':'1024x1024'}],'info':{'author':'xcode','version':1}}))
(folder.parent/'Contents.json').write_text(json.dumps({'info':{'author':'xcode','version':1}}))
