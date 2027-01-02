# Downloads CC0 models and textures from Poly Haven: python3 -I fetch.py model <res> <ids...> | tex <res> <ids...>
import json,sys,urllib.request,pathlib,hashlib,concurrent.futures as cf
kind,res,*ids=sys.argv[1:]; UA={"User-Agent":"asset-check/1.0"}
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=90).read()
def save(p,u,md5):
    p.parent.mkdir(parents=True,exist_ok=True)
    if p.exists() and hashlib.md5(p.read_bytes()).hexdigest()==md5: return
    b=get(u); assert hashlib.md5(b).hexdigest()==md5,u; p.write_bytes(b)
jobs=[]
for i in ids:
    d=json.loads(get("https://api.polyhaven.com/files/"+i)); base=pathlib.Path("ph")/i
    if kind=="hdri":
        h=d["hdri"][res]["hdr"]; jobs.append((base/"light.hdr",h["url"],h["md5"])); t=d["tonemapped"]; jobs.append((base/"sky.jpg",t["url"],t["md5"])); continue
    if kind=="model":
        g=d["gltf"][res]["gltf"]; jobs.append((base/(i+".gltf"),g["url"],g["md5"]))
        for n,f in g["include"].items():
            assert ".." not in n and not n.startswith("/"); jobs.append((base/n,f["url"],f["md5"]))
    else:
        for m,k in (("Diffuse","diff"),("nor_gl","nor"),("arm","arm")):
            f=d[m][res]["jpg"]; jobs.append((base/(k+".jpg"),f["url"],f["md5"]))
with cf.ThreadPoolExecutor(8) as ex: list(ex.map(lambda j:save(*j),jobs))
for i in ids: print(i,sum(f.stat().st_size for f in (pathlib.Path("ph")/i).rglob("*") if f.is_file())//1000,"KB")
