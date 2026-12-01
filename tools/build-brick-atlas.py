"""Build a synchronized 64-brick PBR atlas from the user's original scan.
Measured source-specific segmentation; originals are untouched.
"""
import hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
FOLDER=ROOT/'public/materials/sexkaitb'
PITCH=[.18,.06]
CELL=(256,128);PAD=4;GRID=8

def default_crops():
    height=np.asarray(Image.open((ROOT/'public/materials/sexkaitb/height.webp')).convert('L'),dtype=float)
    profile=height.mean(1)
    rows=[i for i in range(1024) if profile[i]<124 and profile[i]==min(profile[max(0,i-22):min(1024,i+23)])]
    crops=[]
    for top,bottom in zip(rows,rows[1:]):
        if not 50<bottom-top<70:continue
        p=height[top+9:bottom-9].mean(0)
        cuts=[i for i in range(1024) if p[i]<125 and p[i]==min(p[max(0,i-12):min(1024,i+13)])]
        for left,right in zip(cuts,cuts[1:]):
            if 80<right-left<100:crops.append([left,top,right,bottom])
    assert len(crops)>=64
    indices=np.random.default_rng(37019).choice(len(crops),64,replace=False)
    crops=[crops[i] for i in indices]
    return crops

PROFILES={
 'uehgfgag':(18,175,45,75,160,300,20,176,False),
 'vcwhagu':(18,145,45,85,80,200,12,138,False),
 'tgzpcj3bw':(20,175,60,85,160,240,15,170,True),
 'uizjbdpew':(20,217,60,85,120,175,18,212,False),
}

def source_crops(ident):
    if ident=='sexkaitb':return default_crops()
    if ident=='tgshdjwk':
        rows=[0,128,256,384,512,640,768,896,1024]
        return [[l,a,r,b] for row,(a,b) in enumerate(zip(rows,rows[1:])) for l,r in zip(([164,407,697,942] if row%2==0 else [35,279,574,820]),([407,697,942] if row%2==0 else [279,574,820]))]
    rad,threshold,dy0,dy1,w0,w1,xrad,xthreshold,invert=PROFILES[ident]
    height=np.asarray(Image.open(ROOT/'public/materials'/ident/'height.webp').convert('L'),dtype=float)
    if invert:height=255-height
    profile=np.convolve(np.pad(height.mean(1),(2,2),mode='wrap'),np.ones(5)/5,mode='valid')
    rows=[i for i in range(1024) if profile[i]<threshold and profile[i]==min(profile[max(0,i-rad):min(1024,i+rad+1)])]
    crops=[]
    for top,bottom in zip(rows,rows[1:]):
        if not dy0<bottom-top<dy1:continue
        pad=int((bottom-top)*.15)
        p=height[top+pad:bottom-pad].mean(0);p=np.convolve(np.pad(p,(1,1),mode='wrap'),np.ones(3)/3,mode='valid')
        cuts=[i for i in range(1024) if p[i]<xthreshold and p[i]==min(p[max(0,i-xrad):min(1024,i+xrad+1)])]
        for left,right in zip(cuts,cuts[1:]):
            if w0<right-left<w1:crops.append([left,top,right,bottom])
    assert len(crops)>=20,(ident,len(crops))
    return crops

def build(ident,metres):
    folder=ROOT/'public/materials'/ident
    candidates=source_crops(ident)
    if ident=='sexkaitb':crops=candidates;pitch=PITCH
    else:
        rng=np.random.default_rng(37019)
        chosen=[]
        while len(chosen)<64:chosen.extend(rng.permutation(len(candidates)).tolist())
        crops=[candidates[i] for i in chosen[:64]]
        median=np.median([[b[2]-b[0],b[3]-b[1]] for b in candidates],axis=0)
        pitch=[round(float(median[i]*metres[i]/1024),4) for i in range(2)]
    invert=ident=='tgzpcj3bw'
    source_hashes={};output_hashes={}
    size=(CELL[0]-2*PAD,CELL[1]-2*PAD)
    xx,yy=np.meshgrid(np.arange(size[0]),np.arange(size[1]))
    dx=np.minimum(xx,size[0]-1-xx);dy=np.minimum(yy,size[1]-1-yy)
    bevel=(2,1.5) if ident=='uizjbdpew' else (4,2) if ident=='tgshdjwk' else (8,4)
    edge=np.minimum(np.clip((dx-1)/bevel[0],0,1),np.clip((dy-1)/bevel[1],0,1))
    edge=edge*edge*(3-2*edge)
    for name in ['color','normal','orm','height']:
        source=folder/(name+'.webp');im=Image.open(source).convert('RGB')
        if invert:
            pixels=np.asarray(im).copy()
            if name=='height':pixels=255-pixels
            if name=='normal':pixels[:,:,:2]=255-pixels[:,:,:2]
            im=Image.fromarray(pixels)
        source_hashes[name]=hashlib.sha256(source.read_bytes()).hexdigest()
        # Common mortar boundaries prevent seams between independently chosen bricks.
        if ident=='sexkaitb':canonical=np.array({'color':[112,105,94],'normal':[128,128,255],'orm':[255,190,0],'height':[116,116,116]}[name],dtype=float)
        else:
            small=np.asarray(im.resize((1024,1024)),dtype=float)
            boundaries=np.concatenate([small[min(1023,b[1]),b[0]:b[2]] for b in candidates])
            canonical=np.percentile(boundaries,20 if name=='height' else 50,axis=0)
            if name=='normal':canonical=np.array([128,128,255],dtype=float)
            if name=='orm':canonical[2]=0
        atlas=Image.new('RGB',(CELL[0]*GRID,CELL[1]*GRID))
        for i,source_bbox in enumerate(crops):
            bbox=list(source_bbox)
            if ident=='tgshdjwk':
                ix=(bbox[2]-bbox[0])*.025;iy=(bbox[3]-bbox[1])*.085
                bbox=[bbox[0]+ix,bbox[1]+iy,bbox[2]-ix,bbox[3]-iy]
            box=(bbox[0]/1024*im.width,bbox[1]/1024*im.height,bbox[2]/1024*im.width,bbox[3]/1024*im.height)
            piece=np.asarray(im.resize(size,Image.Resampling.LANCZOS,box=box),dtype=float)
            if name=='color':
                # Blend in linear light, retaining each scanned brick's natural color.
                x=piece/255;c=canonical/255
                x=np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4);c=np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
                x=x*edge[:,:,None]+c*(1-edge[:,:,None])
                piece=255*np.where(x<=.0031308,x*12.92,1.055*np.maximum(x,0)**(1/2.4)-.055)
            else:
                piece=piece*edge[:,:,None]+canonical*(1-edge[:,:,None])
                if name=='normal':
                    n=piece/127.5-1
                    if ident!='sexkaitb':
                        # Add the slope of the synthesized mortar bevel to the source normal.
                        hm=Image.open(folder/'height.webp').convert('L')
                        hp=np.asarray(hm.resize(size,Image.Resampling.LANCZOS,box=tuple(bbox)),dtype=float)/255
                        if invert:hp=1-hp
                        raw=np.asarray(hm,dtype=float)
                        if invert:raw=255-raw
                        edge_heights=np.concatenate([raw[min(1023,b[1]),b[0]:b[2]] for b in candidates])
                        floor_h=np.percentile(edge_heights,20)/255
                        ey,ex=np.gradient(edge)
                        amplitude=min(.07,HEIGHTS[ident]*.75)
                        extra_x=(hp-floor_h)*ex/(pitch[0]/size[0])*amplitude
                        extra_y=(hp-floor_h)*ey/(pitch[1]/size[1])*amplitude
                        n[:,:,0]-=extra_x*n[:,:,2];n[:,:,1]+=extra_y*n[:,:,2]
                    n/=np.maximum(np.linalg.norm(n,axis=2,keepdims=True),1e-6);piece=(n+1)*127.5
            # Constant gutter, with matching opposite edges for all PBR channels.
            cell=Image.new('RGB',CELL,tuple(int(v) for v in canonical));cell.paste(Image.fromarray(np.uint8(np.clip(piece,0,255)+.5)),(PAD,PAD))
            atlas.paste(cell,((i%GRID)*CELL[0],(i//GRID)*CELL[1]))
        target=folder/('brick-'+name+'.webp')
        if name=='color':atlas.save(target,quality=94,method=6)
        else:atlas.save(target,lossless=True,method=6)
        output_hashes[name]=hashlib.sha256(target.read_bytes()).hexdigest()
        print(ident,name,flush=True)
    receipt={'id':ident,'invertRelief':invert,'sourceInsetFraction':([.025,.085] if ident=='tgshdjwk' else [0,0]),'bevelPixels':list(bevel),'uniqueSourceRegions':len(set(tuple(b) for b in crops)),'seed':37019,'sourceBounds':crops,'grid':[GRID,GRID],'cellPixels':list(CELL),'paddingPixels':PAD,'pitchMetres':pitch,'sourceSha256':source_hashes,'outputSha256':output_hashes}
    (folder/'brick-atlas.json').write_text(json.dumps(receipt,indent=2)+'\n',encoding='utf8')
    return pitch

def run():
    catalog_path=ROOT/'public/materials/catalog.json';catalog=json.loads(catalog_path.read_text(encoding='utf8'))
    global HEIGHTS
    HEIGHTS={item['id']:item['heightMetres'] for item in catalog}
    for item in catalog:
        ident=item['id'];item['masonryAtlas']=ident in ['sexkaitb','tgshdjwk',*PROFILES]
        item['stochasticStone']=ident in ['vjqifhu','tdblbcyt']
        item['atlasPitch']=build(ident,item['metres']) if item['masonryAtlas'] else [0,0]
    catalog_path.write_text(json.dumps(catalog,indent=2)+'\n',encoding='utf8')
    keys=['id','name','roles','metres','heightMetres','reduceRepeat','masonryAtlas','atlasPitch','stochasticStone','roofAtlas','roofPitch','roofStagger']
    (ROOT/'src/scene/textureCatalog.ts').write_text('// Generated by the material import and atlas tools.\nexport const TEXTURE_CATALOG = '+json.dumps([{k:m.get(k,[0,0] if k in ['atlasPitch','roofPitch'] else False) for k in keys} for m in catalog],indent=2)+' as const;\n',encoding='utf8')
if __name__=='__main__':run()
