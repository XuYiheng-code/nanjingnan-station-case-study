import math, json
from PIL import Image, ImageDraw, ImageFont
im=Image.open('geo/z18.jpg'); MPP=0.5065852416714388
C=(1619.1,1560.75); ANG=28.29
x0,y0,z=217568,106474,18
gx=(x0*256+C[0])/256; gy=(y0*256+C[1])/256; n=2**z
lon=gx/n*360-180; lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*gy/n))))
# rotate around roof center clockwise by ANG so long axis vertical
r=im.rotate(-ANG,resample=Image.BICUBIC,center=C,expand=False)
# shift so center at image center
W=3328; out=Image.new('RGB',(W,W)); out.paste(r,(int(W/2-C[0]),int(W/2-C[1])))
out.save('geo/rect_full.jpg',quality=92)
json.dump({'center_px':C,'center_lat':lat,'center_lon':lon,'rot_deg_ccw':ANG,'mpp':MPP,'note':'Google satellite z18; China imagery likely GCJ-02 shifted'},open('geo/frame.json','w'),indent=1)
print(lat,lon)
def grid(img,ox,oy,step=50,lab=True):
    d=ImageDraw.Draw(img); f=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',14)
    w,h=img.size
    for m in range(-1000,1001,step):
        p=W/2+m/MPP
        X=p-ox; Y=p-oy
        col=(255,0,0) if m==0 else (255,255,0)
        if 0<=X<w: d.line([(X,0),(X,h)],fill=col,width=1); lab and d.text((X+2,2),str(m),fill=col,font=f)
        if 0<=Y<h: d.line([(0,Y),(w,Y)],fill=col,width=1); lab and d.text((2,Y+2),str(m),fill=col,font=f)
    return img
import sys
