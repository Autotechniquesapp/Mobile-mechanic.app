import base64, io, re, sys
from pathlib import Path
from PIL import Image
import xml.etree.ElementTree as ET

root=Path(sys.argv[1])
svg=Path("app-icon.svg").read_text()
logo=Image.open(io.BytesIO(base64.b64decode(re.search(r'data:image/webp;base64,([A-Za-z0-9+/=]+)',svg)[1]))).convert("RGBA")
def render(path, fraction, transparent=False):
    with Image.open(path) as old:
        w,h=old.size
    canvas=Image.new("RGBA",(w,h),(0,0,0,0) if transparent else (7,7,9,255))
    art=logo.copy()
    art.thumbnail((max(1,int(w*fraction)),max(1,int(h*fraction))),Image.Resampling.LANCZOS)
    canvas.alpha_composite(art,((w-art.width)//2,(h-art.height)//2))
    canvas.save(path)
res=root/"res"
icons=list(res.glob("mipmap-*/ic_launcher*.png"))
splashes=list(res.glob("drawable*/splash.png"))
assert icons and splashes, "Expected original Android branding resources missing"
for p in icons:
    fg="foreground" in p.name
    render(p,0.60 if fg else 0.88,fg)
for p in splashes:
    render(p,0.55)
for p in res.glob("mipmap-anydpi*/ic_launcher*.xml"):
    p.write_text('<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@drawable/mma_launcher_background"/><foreground android:drawable="@mipmap/ic_launcher_foreground"/></adaptive-icon>')
for p in res.glob("drawable*/mma_launcher_foreground.xml"):
    p.write_text('<bitmap xmlns:android="http://schemas.android.com/apk/res/android" android:src="@mipmap/ic_launcher_foreground" android:gravity="center"/>')
for p in res.glob("drawable*/mma_launcher_background.xml"):
    p.write_text('<shape xmlns:android="http://schemas.android.com/apk/res/android"><solid android:color="#070709"/></shape>')
y=root/"apktool.yml"
s=y.read_text()
s,n=re.subn(r'(?m)^(\s*versionCode:\s*).+$',r'\g<1>5',s); assert n==1
s,n=re.subn(r'(?m)^(\s*versionName:\s*).+$',r'\g<1>1.4',s); assert n==1
y.write_text(s)
print(f"Updated {len(icons)} launcher PNGs and {len(splashes)} splash PNGs")
