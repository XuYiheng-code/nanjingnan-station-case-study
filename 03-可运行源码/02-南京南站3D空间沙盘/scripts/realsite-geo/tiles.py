import math, sys, os, urllib.request, concurrent.futures as cf
from PIL import Image
lat,lon,z,half,out=float(sys.argv[1]),float(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),sys.argv[5]
def t(lat,lon,z):
    n=2**z; x=(lon+180)/360*n; y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n; return x,y
cx,cy=t(lat,lon,z); x0,y0=int(cx)-half,int(cy)-half; N=2*half+1
d=os.path.join(os.path.dirname(out),'tiles'); os.makedirs(d,exist_ok=True)
def get(ij):
    i,j=ij; p=f"{d}/s{z}_{x0+i}_{y0+j}.jpg"
    if not os.path.exists(p):
        u=f"https://mt{(i+j)%4}.google.com/vt/lyrs=s&x={x0+i}&y={y0+j}&z={z}"
        req=urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'})
        import time
        for k in range(6):
            try: open(p,'wb').write(urllib.request.urlopen(req,timeout=20).read()); break
            except Exception as e:
                time.sleep(1.5*(k+1))
                if k==5: raise
    return ij,p
img=Image.new('RGB',(256*N,256*N))
with cf.ThreadPoolExecutor(8) as ex:
    for (i,j),p in ex.map(get,[(i,j) for i in range(N) for j in range(N)]):
        img.paste(Image.open(p),(i*256,j*256))
img.save(out,quality=90)
mpp=156543.03392*math.cos(math.radians(lat))/2**z
print('tile origin',x0,y0,'N',N,'m/px',mpp,'size',img.size)
