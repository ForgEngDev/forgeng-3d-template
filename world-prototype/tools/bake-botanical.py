"""Bake original seeded trees, their orthographic crown views and cutout atlas for Obala."""
import math
import random
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / "src/assets/landscape"
SPECIES = ("palm", "willow", "poplar", "fir", "pine", "scrub")
TILE, GRID = 192, 8
TAU = math.tau
LEAVES = [(64,108,46),(102,132,65),(72,110,55),(53,91,73),(69,101,73),(79,112,51)]
WOOD = [(142,124,95),(101,91,66),(133,139,117),(116,98,80),(147,105,74),(104,89,63)]


def color(base, value):
    return tuple(max(0, min(255, round(channel * value))) for channel in base)


def leaf_art(kind, variant):
    rng = random.Random(109 + 29*kind + variant)
    tile = Image.new("RGBA", (TILE,TILE))
    draw = ImageDraw.Draw(tile)
    green = LEAVES[kind]
    def xy(p):
        return tuple(round(n*(TILE-1)) for n in p)
    def line(a,b,col,width=1):
        draw.line((xy(a),xy(b)), fill=col, width=width)
    def blade(a,b,width,col):
        dx,dy=b[0]-a[0],b[1]-a[1]
        length=math.hypot(dx,dy)
        nx,ny=-dy/length*width,dx/length*width
        m=(a[0]+.55*dx,a[1]+.55*dy)
        l=(m[0]+nx,m[1]+ny); r=(m[0]-nx,m[1]-ny)
        draw.polygon([xy(p) for p in [a,l,b,r]], fill=col)
        draw.polygon([xy(p) for p in [a,b,r]], fill=color(col,.81))
    line((.5,.998),(.5,.013),color(green,1.28),2)
    if kind==0:
        for i in range(39):
            t=(i+1)/41
            for side in [-1,1]:
                width=(.43+.045*rng.random())*(.40+.60*math.sin(math.pi*t)**.68)
                blade((.5,1-t),(.5+side*width,max(.012,1-t-.07-.13*(1-t))),.008+rng.random()*.004,
                      color(green,.78+.49*rng.random()+.13*t))
    else:
        needle=kind in (3,4)
        count=17 if needle else 12
        for i in range(count):
            t=(i+.55)/count
            for side in [-1,1]:
                run=(.41+.055*rng.random())*(.32+.68*math.sin(math.pi*t)**.7)
                start=(.5,1-t*.84)
                tip=(.5+side*run,max(.05,start[1]-.10-.17*t))
                line(start,tip,color(WOOD[kind],.84),2)
                n=23 if needle else 9
                for j in range(n):
                    q=(j+.15)/n
                    x=start[0]+(tip[0]-start[0])*q;y=start[1]+(tip[1]-start[1])*q
                    for sign in [-1,1]:
                        length=(.054+.065*rng.random())*(1-.29*q)
                        dx=side*length*(.32+.72*rng.random())
                        dy=sign*length*(.42+.42*rng.random())
                        if kind==1: dy=.035+abs(dy)
                        blade((x,y),(x+dx,y+dy),(.006 if needle else .011 if kind==1 else .024)*(.72+.5*rng.random()),
                              color(green,.66+.45*q+.38*rng.random()+.09*variant))
    return tile


def bark_art(kind):
    rng=np.random.default_rng(313+kind)
    y,x=np.mgrid[:TILE,:TILE]/TILE
    grit=rng.normal(0,.035,(TILE,TILE))
    if kind==0:
        ring=(y*43+.56*np.sin(TAU*y*2)+.15*np.sin(TAU*x)+.09*np.sin(TAU*(2*x+y)))%1
        grain=np.sin(TAU*(39*x+.18*np.sin(TAU*y*5)))
        relief=.97+.09*np.exp(-((ring-.28)/.16)**2)-.15*np.exp(-((ring-.12)/.10)**2)+.035*grain
    else:
        groove=(x*(11 if kind==2 else 17)+.40*np.sin(TAU*(y+x))+.22*np.sin(TAU*(3*y-x)))%1
        relief=.96-.26*np.exp(-((groove-.1)/.10)**2)+.14*np.exp(-((groove-.29)/.14)**2)
    return Image.fromarray(np.uint8(np.clip((relief+grit)[:,:,None]*WOOD[kind],0,255))).convert("RGBA")


class Tree:
    def __init__(self,kind):
        self.kind=kind
        self.pos=[];self.norm=[];self.uv=[];self.faces=[]

    def vertex(self,p,n,u,v,tile):
        n=np.asarray(n); self.norm.append(n/max(np.linalg.norm(n),1e-8))
        self.pos.append(p)
        self.uv.append(((tile%GRID+.009+.982*u)/GRID,(tile//GRID+.009+.982*v)/GRID))
        return len(self.pos)-1

    def tube(self,path,radii,sides):
        start=len(self.pos)
        for j,p in enumerate(path):
            tangent=np.subtract(path[min(j+1,len(path)-1)],path[max(j-1,0)])
            tangent/=np.linalg.norm(tangent)
            a=np.cross(tangent,[0,0,1] if abs(tangent[2])<.9 else [1,0,0]);a/=np.linalg.norm(a)
            b=np.cross(a,tangent)
            for k in range(sides+1):
                n=a*math.cos(TAU*k/sides)+b*math.sin(TAU*k/sides)
                self.vertex(p+n*radii[j],n,k/sides,1-j/(len(path)-1),16+self.kind)
            if not j:continue
            for k in range(sides):
                i=start+(j-1)*(sides+1)+k;l=i+sides+1
                self.faces.extend([(i,l,i+1),(i+1,l,l+1)])

    def spray(self,curve,side,width,steps,tile):
        start=len(self.pos)
        for j in range(steps+1):
            t=j/steps;p=curve(t)
            w=width*(.34+.66*math.sin(math.pi*t)**.65)
            for edge in [-1,0,1]:
                q=p+edge*w*side
                q=q+np.array([0,-abs(edge)*w*.38,0])
                n=[q[0]*2.8+edge*.18*side[0],.42+q[1]*.56,q[2]*2.8+edge*.18*side[2]]
                self.vertex(q,n,(1+edge)/2,1-t,tile)
            if not j:continue
            for k in range(2):
                i=start+(j-1)*3+k
                self.faces.extend([(i,i+3,i+1),(i+1,i+3,i+4)])

    def write(self,name):
        indices=np.array(self.faces,dtype="<u4")
        with (ASSETS/(name+".bin")).open("wb") as f:
            f.write(struct.pack("<II",len(self.pos),indices.size))
            for array in [self.pos,self.norm,self.uv]:f.write(np.asarray(array,dtype="<f4").tobytes())
            f.write(indices.tobytes())


def grow(kind,middle):
    rng=random.Random(1913+kind*739)
    tree=Tree(kind)
    def vec(x,y,z):return np.array([x,y,z],dtype=float)
    up=vec(0,1,0)
    def axis(angle):return vec(math.cos(angle),0,math.sin(angle))
    top=[.79,.78,.84,.995,.83,.43][kind]
    lean=[.097,.045,.018,.009,.056,.025][kind]
    radius=[.021,.042,.024,.031,.040,.023][kind]
    def trunk(t):return vec(lean*t*t,top*t,-.3*lean*math.sin(math.pi*t))
    ts=np.linspace(0,1,5 if middle else 10)
    tree.tube([trunk(t) for t in ts],[radius*(1-.81*t+.38*math.exp(-20*t)) for t in ts],5 if middle else 9)
    if kind==0:
        for i in range(21):
            angle=i*2.39996+rng.uniform(-.17,.17); d=axis(angle); side=axis(angle+math.pi/2)
            tier=i%3; length=[.40,.34,.21][tier]*rng.uniform(.85,1.12)
            upstroke=[.30,.51,.66][tier]; end=[-.22,-.045,.13][tier]
            root=trunk(1)-up*.012*(2-tier)
            def frond(t):return root+d*length*t+up*(upstroke*t+(end-upstroke)*t*t)
            if middle and i%4==3:continue
            tree.spray(frond,side,.061 if tier<2 else .047,3 if middle else 8,kind*2+i%2)
        return tree
    conifer=kind in (3,4)
    count=[0,15,25,43,21,25][kind]
    for i in range(count):
        t=(i+.4)/count
        angle=i*2.39996+rng.uniform(-.31,.31);d=axis(angle);side=axis(angle+math.pi/2)
        width=[0,.37,.145,.285,.33,.36][kind]*rng.uniform(.83,1.11)
        base=[0,.28,.19,.14,.45,.09][kind]
        root=trunk(base+t*(1-base))
        if kind==5:
            root=trunk(.04+.35*t)+d*.06
        if kind==3:width*=1-.92*t
        elif kind==2:width*=.55+.45*math.sin(math.pi*t)
        else:width*=1-.58*t
        lift=[0,.29,.22,.06,.21,.17+.38*t][kind]*(1-.54*t)
        def limb(u):return root+d*width*u+up*(lift*u + (0 if kind==3 else .057)*math.sin(math.pi*u))
        end=limb(1)
        if middle and i%3==2:continue
        if not middle or i%2==0:
            tree.tube([limb(s) for s in [0,.53,1]], [radius*.39*(1-.52*t),radius*.23,.003],3 if middle else 5)
        sprays=3 if middle else 7
        for j in range(sprays):
            f=(j+.55)/sprays; alternate=(-1)**j
            branch=limb(.20+.80*f)
            lateral=axis(angle+alternate*(.27+.78*(1-f)))
            cross=axis(angle+alternate*(.27+.78*(1-f))+math.pi/2)
            if kind==1:
                # Pendant branchlets hang from an arching scaffold.
                start=branch+side*alternate*.030
                def strand(s):return start+lateral*(.082*s)+up*(.065*math.sin(math.pi*s)-(.26+.10*(1-t))*s)
                tree.spray(strand,cross,.062*(1.28 if middle else 1),2 if middle else 4,2*kind+j%2)
            else:
                span=[0,0,.095,.12,.15,.19][kind]*(1-.52*t)*(1.22 if middle else 1)
                rise=[0,0,.17,-.055,.10,.15][kind]*(1-.45*t)
                def twig(s):return branch+lateral*span*s+up*(rise*s+.046*math.sin(math.pi*s))
                tree.spray(twig,cross,span*(.63 if conifer else .83),1 if middle else 2,2*kind+j%2)
    # Use the same metre frame for all tiers, including low bushes.
    return tree


def portrait(tree,atlas,view):
    # Fixed orthographic projection, shared with the three runtime cards.
    p=np.array(tree.pos);norm=np.array(tree.norm);uv=np.array(tree.uv)
    x,y,z=p.T
    sx,sy,depth=[(x,1.08-y,z),(z,1.08-y,-x),(x,z+.59,y)][view]
    width,height=1.18,(1.18 if view==2 else 1.08)
    xy=np.stack([(sx/width+.5)*TILE,sy/height*TILE],axis=1)
    image=np.zeros((TILE,TILE,4),dtype=np.uint8);zbuf=np.full((TILE,TILE),-np.inf)
    for tri in tree.faces:
        ids=list(tri);a,b,c=xy[ids]
        lo=np.maximum(0,np.floor(np.min(xy[ids],axis=0)).astype(int));hi=np.minimum(TILE,np.ceil(np.max(xy[ids],axis=0)).astype(int)+1)
        if np.any(hi<=lo):continue
        u=b-a;v=c-a;det=u[0]*v[1]-v[0]*u[1]
        if abs(det)<1e-6:continue
        iy,ix=np.mgrid[lo[1]:hi[1],lo[0]:hi[0]];dx=ix+.5-a[0];dy=iy+.5-a[1]
        s=(dx*v[1]-dy*v[0])/det;t=(u[0]*dy-u[1]*dx)/det
        w=np.stack([1-s-t,s,t],axis=-1);at=w@uv[ids]
        tex=atlas[np.clip((at[:,:,1]*len(atlas)).astype(int),0,len(atlas)-1),np.clip((at[:,:,0]*len(atlas)).astype(int),0,len(atlas)-1)]
        h=w@depth[ids];take=(w.min(axis=2)>=0)&(tex[:,:,3]>40)&(h>zbuf[iy,ix])
        if not np.any(take):continue
        xx,yy=ix[take],iy[take]
        light=np.clip(.78+.20*(w[take]@norm[ids]@np.array([-.3,.84,.44])),.63,1.02)
        image[yy,xx,:3]=np.uint8(tex[take,:3]*light[:,None]);image[yy,xx,3]=255
        zbuf[yy,xx]=h[take]
    return Image.fromarray(image)


def meadow_art():
    rng=random.Random(71853)
    im=Image.new("RGBA",(TILE*2,TILE*2))
    draw=ImageDraw.Draw(im)
    def xy(x,y):return (round(x*(im.width-1)),round(y*(im.height-1)))
    for i in range(210):
        x=.06+.88*rng.random()
        root=1-rng.uniform(0,.10)
        height=rng.uniform(.24,.85)*(.55+.45*math.sin(math.pi*x))
        bend=rng.uniform(-.14,.15)
        w=rng.uniform(.003,.009)
        value=rng.randint(162,248)
        for j in range(4):
            a,b=j/4,(j+1)/4
            def edge(t,side):return xy(x+bend*t*t+side*w*(1-t),root-height*t)
            tone=round(value*(.61+.39*b))
            draw.polygon([edge(a,-1),edge(a,1),edge(b,1),edge(b,-1)],fill=(tone,tone,tone,255))
    return im.resize((TILE,TILE),Image.Resampling.LANCZOS)

def turf_art():
    """A porous mat of short bent leaves under the taller shoots, seen from above."""
    rng=random.Random(843)
    im=Image.new("RGBA",(TILE*2,TILE*2))
    draw=ImageDraw.Draw(im)
    roll=im.width/2
    for _ in range(8400):
        r=math.sqrt(rng.random());a=rng.random()*TAU
        x,z=r*math.cos(a),r*math.sin(a)
        edge=.96+.033*math.sin(5*a)+.018*math.cos(9*a)
        if r>edge or rng.random()>min(1,(edge-r)*5):continue
        angle=.60*math.sin(5*x+2*z)+.48*math.cos(6*z)+rng.uniform(-1.1,1.1)
        length=rng.uniform(2,13);w=rng.uniform(.6,1.7)
        dx,dz=length*math.cos(angle),length*math.sin(angle)
        px,pz=(x+1)*roll,(z+1)*roll
        tone=rng.randint(135,226)
        draw.polygon([(px,pz),(px+.45*dx-w,pz+.45*dz+w),(px+dx,pz+dz),(px+.5*dx+w,pz+.5*dz-w)],fill=(tone,tone,tone,255))
    return im.resize((TILE,TILE),Image.Resampling.LANCZOS)


def main():
    atlas=Image.new("RGBA",(GRID*TILE,GRID*TILE))
    def paste(slot,tile):atlas.paste(tile,(slot%GRID*TILE,slot//GRID*TILE))
    for kind in range(len(SPECIES)):
        for variant in range(2):paste(2*kind+variant,leaf_art(kind,variant))
        paste(16+kind,bark_art(kind))
    paste(12,meadow_art())
    paste(13,turf_art())
    source=np.array(atlas)
    for kind,name in enumerate(SPECIES):
        tree=grow(kind,False);middle=grow(kind,True)
        tree.write(name+"-stand");middle.write(name+"-middle")
        for view in range(3):paste(32+kind*3+view,portrait(tree,source,view))
        print(name,len(tree.faces),len(middle.faces),flush=True)
    atlas.save(ASSETS/"botanical.webp",lossless=True,method=5)
    # Filter each cell independently, preserving covered area at the 0.16 cutoff.
    sheet=Image.new("RGBA",(atlas.width//2,atlas.width))
    size=atlas.width//2;offset=0
    while size>=2*GRID:
        n=size//GRID
        for k in list(range(14))+list(range(16,22))+list(range(32,50)):
            x=k%GRID;y=k//GRID
            original=atlas.crop((x*TILE,y*TILE,(x+1)*TILE,(y+1)*TILE))
            cell=original.resize((n,n),Image.Resampling.BOX);alpha=np.array(cell.getchannel("A")).astype(float)
            coverage=(np.array(original.getchannel("A"))>=41).mean()
            if 0<coverage<1:
                gain=np.clip(41/max(1,np.quantile(alpha,1-coverage)),.3,2.4)
                cell.putalpha(Image.fromarray(np.uint8(np.clip(alpha*gain,0,255))))
            sheet.paste(cell,(x*n,offset+y*n))
        offset+=size;size//=2
    sheet.crop((0,0,sheet.width,offset)).save(ASSETS/"botanical-mips.webp",lossless=True,method=5)


if __name__=="__main__":main()
