import json, math
from PIL import Image, ImageDraw
F=json.load(open('geo/frame.json')); LAT0,LON0=F['center_lat'],F['center_lon']; A=math.radians(28.29)
MPP=F['mpp']; W=3328
R=6378137.0
def local(lat,lon):
    e=math.radians(lon-LON0)*R*math.cos(math.radians(LAT0)); n=math.radians(lat-LAT0)*R
    # station frame: x along tracks (bearing 90-28.29), z along long axis (bearing 180-28.29)
    x= e*math.cos(A)+n*math.sin(A)
    z=-n*math.cos(A)+e*math.sin(A)
    return x,z
d=json.load(open('geo/osm.json')); out=[]
for el in d['elements']:
    if 'geometry' not in el: continue
    t=el.get('tags',{}); pts=[local(p['lat'],p['lon']) for p in el['geometry']]
    out.append({'id':el['id'],'tags':t,'pts':[[round(x,2),round(z,2)] for x,z in pts]})
json.dump(out,open('geo/osm_local.json','w'),ensure_ascii=False)
im=Image.open('geo/rect_full.jpg'); dr=ImageDraw.Draw(im)
col=lambda t:(255,60,60) if 'building' in t else (0,255,255) if t.get('railway') else (255,0,255) if t.get('railway')=='platform' else (255,255,0)
for o in out:
    p=[(W/2+x/MPP,W/2+z/MPP) for x,z in o['pts']]
    if len(p)>1: dr.line(p,fill=col(o['tags']),width=2)
im.crop((W/2-1400,W/2-1400,W/2+1400,W/2+1400)).resize((1400,1400)).save('geo/osm_overlay.jpg',quality=85)
print(len(out))
