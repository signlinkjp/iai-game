"""Export approved pose sheets into transparent WebP cels and wardrobe variants."""
from pathlib import Path
from PIL import Image
import numpy as np

colors = dict(blue=218, red=352, black=230, white=220, green=145, gold=43, purple=273)
fabric = dict(samurai=220, ninja=274, kunoichi=350, warlord=149, lord=285, jester=286)
for sheet in sorted(Path('pose-sheets').glob('*.png')):
    name = sheet.stem.split('-',1)[1]
    import sys
    if sys.argv[1:] and name not in sys.argv[1:]: continue
    image = Image.open(sheet).convert('RGBA')
    cutoff=230 if name in ("lord","warlord","jester") else 48
    a=np.asarray(image.getchannel("A")).astype(float)
    image.putalpha(Image.fromarray(np.clip((a-cutoff)*255/(250-cutoff),0,255).astype("uint8")))
    w,h = image.size
    dest = Path('assets/fighters') / name
    dest.mkdir(parents=True,exist_ok=True)
    for pose in range(6):
        x,y=pose%3,pose//3
        cell=image.crop((round(x*w/3),round(y*h/2),round((x+1)*w/3),round((y+1)*h/2)))
        hsv=np.asarray(cell.convert('RGB').convert('HSV')).astype(float)
        hue,sat,val=hsv.transpose(2,0,1)
        delta=abs((hue*360/255-fabric[name]+180)%360-180)
        weight=np.clip((42-delta)/16,0,1)*np.clip((sat-40)/40,0,1)
        # Only pigmented cloth below the head. Preserve gilt, steel, skin and ink.
        weight[:round(cell.height*.34)]=0
        rgb=np.asarray(cell.convert('RGB')).astype(float)
        for color,target in colors.items():
            shade=hsv.copy()
            shade[:,:,0]=target*255/360
            if color in ('white','black'):
                shade[:,:,1]=16
                shade[:,:,2]=np.minimum(255,90+val*.75) if color=='white' else val*.52
            dyed=np.asarray(Image.fromarray(shade.astype('uint8'),'HSV').convert('RGB'))
            out=Image.fromarray((rgb+(dyed-rgb)*weight[:,:,None]).astype('uint8'))
            out.putalpha(cell.getchannel('A'))
            out.save(dest/f'{color}-{pose}.webp',quality=88,method=4)
