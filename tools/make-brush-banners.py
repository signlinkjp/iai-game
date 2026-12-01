#!/usr/bin/env python3
"""IAI!! 筆文字バナー生成（3 / 2 / 1 / 決戦 / 見合い / 斬 / 一本）

assets/fonts/YujiBoku.ttf（毛筆フォント）を、ホームの assets/title-brush.webp と同じ
白→金のグラデーション＋太い墨縁取りで描き、透過WebPとして assets/brush/ に書き出す。
字形はフォントそのままなので崩れない。Usage: python3 tools/make-brush-banners.py
"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np, os

FONT=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),"assets","fonts","YujiBoku.ttf")
OUT=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),"assets","brush")
os.makedirs(OUT,exist_ok=True)
S=2  # supersample

def font(sz): return ImageFont.truetype(FONT, sz)

def text_mask(text,size,tracking=0):
    f=font(size)
    d=ImageDraw.Draw(Image.new("L",(8,8)))
    bbs=[d.textbbox((0,0),ch,font=f) for ch in text]
    total=sum(b[2]-b[0] for b in bbs)+tracking*(len(text)-1)
    asc,desc=f.getmetrics()
    pad=int(size*0.35)
    img=Image.new("L",(int(total)+pad*2,asc+desc+pad*2),0)
    dr=ImageDraw.Draw(img)
    x=pad
    for ch,bb in zip(text,bbs):
        dr.text((x-bb[0],pad),ch,font=f,fill=255)
        x+=bb[2]-bb[0]+tracking
    return img.crop(img.getbbox())

def gradient(w,h):
    stops=[(0.0,(255,253,240)),(0.22,(255,239,158)),(0.50,(247,193,63)),(0.78,(206,133,17)),(1.0,(150,86,8))]
    g=Image.new("RGB",(1,h)); px=g.load()
    for y in range(h):
        t=y/max(1,h-1); c=stops[-1][1]
        for i in range(len(stops)-1):
            a,ca=stops[i]; b,cb=stops[i+1]
            if a<=t<=b:
                k=(t-a)/max(1e-6,(b-a)); c=tuple(int(ca[j]+(cb[j]-ca[j])*k) for j in range(3)); break
        px[0,y]=c
    return g.resize((w,h))

def noise(w,h,scale,seed):
    rng=np.random.default_rng(seed)
    small=(max(2,int(h/scale)),max(2,int(w/scale)))
    a=rng.random(small)
    im=Image.fromarray(np.uint8(a*255)).resize((w,h),Image.BICUBIC)
    return np.asarray(im,dtype=np.float32)/255.0

def add_base(m,size):
    """YujiBoku の「1」は斜線だけで単独では「/」に見えるため、筆の「一」を
    下に足して数字の1として読めるようにする（同じフォント・同じ筆致）。"""
    bar=text_mask("一",int(size*0.9))
    target_w=int(m.width*1.25)
    ratio=target_w/max(1,bar.width)
    bar=bar.resize((target_w,max(10,int(bar.height*ratio))),Image.LANCZOS)
    W=max(m.width,bar.width)
    H=m.height+int(bar.height*0.35)
    out=Image.new("L",(W,H),0)
    out.paste(m,(W-m.width,0))
    out.paste(bar,(max(0,(W-bar.width)//2),m.height-int(bar.height*0.55)),bar)
    return out

def make(text,size,tracking=0,stroke=9,seed=7,rot=0,name="out.webp",dirn=1):
    m=text_mask(text,size,tracking=tracking)
    if text=="1": m=add_base(m,size)
    pad=stroke*2+6
    _w,_h=m.size
    padded=Image.new("L",(_w+pad*2,_h+pad*2),0)
    padded.paste(m,(pad,pad))
    m=padded
    w,h=m.size
    mask=np.asarray(m,dtype=np.float32)/255.0
    # 1) sumi underlayer: dilated, roughened edges, shifted like a pulled stroke
    edge=Image.fromarray(np.uint8(np.clip(mask,0,1)*255)).filter(ImageFilter.MaxFilter(stroke*2+1))
    edge=edge.filter(ImageFilter.GaussianBlur(stroke*0.22))
    ea=np.asarray(edge,dtype=np.float32)/255.0
    # tear the outline with a coarse noise so it reads as dry brush, not a vector halo
    tear=noise(w,h,size*0.10,seed+3)
    ea=np.where(ea>0.35, np.clip(ea*(0.45+0.75*tear),0,1), np.clip(ea*(0.2+0.5*tear),0,1))
    # 2) gold fill, streaked with the grain of the brush
    fill=gradient(w,h).convert("RGBA")
    # smooth metallic fill; the brush character comes from the glyph, the edge and the sheen
    a=mask.copy()
    fill.putalpha(Image.fromarray(np.uint8(np.clip(a,0,1)*255)))
    # 3) compose sumi then gold, with a second darker pass for depth
    canvas=Image.new("RGBA",(w,h),(0,0,0,0))
    sumi=Image.new("RGBA",(w,h),(20,10,4,255)); sumi.putalpha(Image.fromarray(np.uint8(np.clip(ea,0,1)*255)))
    canvas.alpha_composite(sumi)
    canvas.alpha_composite(fill)
    # 4) one hand-set tilt
    if rot: canvas=canvas.rotate(rot,resample=Image.BICUBIC,expand=True)
    bb=canvas.getchannel("A").getbbox()
    canvas=canvas.crop(bb)
    path=os.path.join(OUT,name)
    canvas.save(path,quality=80,method=6)
    print(name,canvas.size,os.path.getsize(path))
    return path

specs=[
 ("3",330,"",dict(name="3.webp",seed=11)),
 ("2",330,"",dict(name="2.webp",seed=12)),
 ("1",330,"",dict(name="1.webp",seed=13)),
 ("決戦!!",280,"",dict(name="kessen.webp",seed=14,tracking=10)),
 ("見合い…",150,"",dict(name="miai.webp",seed=15,tracking=3,stroke=7)),
 ("斬!!",300,"",dict(name="kiru.webp",seed=16,tracking=10)),
 ("一本!!",300,"",dict(name="ippon.webp",seed=17,tracking=8)),
]
for text,size,_,kw in specs: make(text,size,**kw)
