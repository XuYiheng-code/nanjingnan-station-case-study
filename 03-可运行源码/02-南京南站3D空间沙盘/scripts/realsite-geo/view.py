import sys
from PIL import Image, ImageDraw, ImageFont
MPP=0.5065852416714388; W=3328
# args: xmin xmax zmin zmax (metres, station frame: x right=ENE, z down=SSE) step out scale
x0,x1,z0,z1,step=map(float,sys.argv[1:6]); out=sys.argv[6]; S=float(sys.argv[7]) if len(sys.argv)>7 else 1
im=Image.open('geo/rect_full.jpg')
px=lambda m: W/2+m/MPP
c=im.crop((int(px(x0)),int(px(z0)),int(px(x1)),int(px(z1))))
c=c.resize((int(c.width*S),int(c.height*S)),Image.LANCZOS)
d=ImageDraw.Draw(c); f=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',13)
m=int(-2000)
while m<=2000:
    X=(px(m)-int(px(x0)))*S; Y=(px(m)-int(px(z0)))*S
    col=(255,40,40) if m==0 else (255,240,0)
    if 0<=X<c.width: d.line([(X,0),(X,c.height)],fill=col); d.text((X+2,2),str(m),fill=col,font=f)
    if 0<=Y<c.height: d.line([(0,Y),(c.width,Y)],fill=col); d.text((2,Y+2),str(m),fill=col,font=f)
    m+=int(step)
c.save(out,quality=88); print(c.size)
