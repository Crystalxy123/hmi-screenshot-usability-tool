"""Generates the fictional demo displays and the default study configuration of the public build.
Output: build/data.js (images as base64 WebP + DEFAULT_CONFIG). Requires Pillow.
Usage:  python src/make_demo_stimuli.py [--font /path/to/CJK-font.ttc]
No real plant content is used: all screens, codes and values are invented."""
import argparse, base64, io, json, os
from PIL import Image, ImageDraw, ImageFont

CANDIDATES = ['/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', '/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc',
              '/System/Library/Fonts/PingFang.ttc', '/System/Library/Fonts/STHeiti Medium.ttc',
              'C:/Windows/Fonts/msyh.ttc', 'C:/Windows/Fonts/simhei.ttf']
ap = argparse.ArgumentParser(); ap.add_argument('--font'); ap.add_argument('--out', default='build/data.js')
ap.add_argument('--db-name', default='hmi_usability_tool_demo', help='browser storage name; give every study build its own')
ARGS = ap.parse_args()
FP = ARGS.font or next((p for p in CANDIDATES if os.path.exists(p)), None)
if not FP: raise SystemExit('No CJK font found; pass --font /path/to/a/Chinese-capable font')
FB = FP
W,H=1600,900
def F(s,b=False): return ImageFont.truetype(FB if b else FP,s)
ST={'old':dict(bg=(214,216,219),panel=(214,216,219),ink=(20,20,20),cell=(176,178,182),cellink=(15,15,15),pipe=(110,30,60),box='white',boxline=(0,0,0),r=0,tank=(190,192,196),gap=1),
    'new':dict(bg=(244,245,247),panel=(255,255,255),ink=(30,35,45),cell=(255,255,255),cellink=(40,50,70),pipe=(80,170,150),box=(255,255,255),boxline=(205,210,218),r=12,tank=(222,226,232),gap=14)}
def frame(v,title,code):
    s=ST[v]; im=Image.new('RGB',(W,H),s['bg']); d=ImageDraw.Draw(im)
    d.rectangle([0,0,W,64],fill=(232,233,236) if v=='old' else (255,255,255))
    d.text((24,14),'演示系统  DEMO',font=F(26,True),fill=s['ink']); d.text((W-330,18),'2026-01-01  08:00:00',font=F(22),fill=(90,90,90))
    d.text((40,84),title,font=F(30,True),fill=s['ink']); d.text((W-260,88),code,font=F(26),fill=s['ink'])
    d.rectangle([0,H-56,W,H],fill=(232,233,236) if v=='old' else (255,255,255))
    for i,t in enumerate(['目录','流程图','趋势','报警','返回']): d.text((60+i*160,H-44),t,font=F(22),fill=(70,70,70))
    d.text((W-420,H-44),'演示数据，非真实电站画面',font=F(20),fill=(150,60,60))
    return im,d,s
def box(d,s,xy,txt,f=22):
    x0,y0,x1,y1=xy
    if s['r']: d.rounded_rectangle(xy,s['r'],fill=s['box'],outline=s['boxline'],width=2)
    else: d.rectangle(xy,fill=s['box'],outline=s['boxline'],width=2)
    tw=d.textlength(txt,font=F(f)); d.text(((x0+x1-tw)/2,y0+(y1-y0-f)/2-3),txt,font=F(f),fill=s['ink'])
def D01(v):
    im,d,s=frame(v,'演示画面目录','DEMO DIR'); hs={}
    cols,rows=6,4; gx,gy=40,150; cw,ch=(W-80-(cols-1)*s['gap'])/cols,(84 if v=='old' else 96)
    n=0
    for r in range(rows):
        for c in range(cols):
            n+=1; x0=gx+c*(cw+s['gap']); y0=gy+r*(ch+s['gap']); xy=(x0,y0,x0+cw,y0+ch); code=f'DEMO-{n:02d}'
            if s['r']: d.rounded_rectangle(xy,10,fill=s['cell'],outline=(220,224,230),width=2); d.ellipse([x0+18,y0+ch/2-12,x0+42,y0+ch/2+12],outline=(80,140,200),width=3)
            else: d.rectangle(xy,fill=s['cell'],outline=(235,235,235),width=1)
            d.text((x0+(56 if s['r'] else 12),y0+ch/2-14),code,font=F(24),fill=s['cellink'])
            if code in ('DEMO-07','DEMO-18'): hs[code]=xy
    return im,{'A':[hs['DEMO-07']],'B':[hs['DEMO-18']]}
def tank(d,s,x,y,w,h,name):
    if s['r']: d.rounded_rectangle([x,y,x+w,y+h],40,fill=s['tank'],outline=(150,155,165),width=3)
    else: d.rectangle([x,y,x+w,y+h],fill=s['tank'],outline=(60,60,60),width=3)
    tw=d.textlength(name,font=F(28,True)); d.text((x+(w-tw)/2,y+h/2-18),name,font=F(28,True),fill=s['ink'])
def pump(d,s,cx,cy,name,on):
    col=(60,180,90) if on else ((235,235,235) if v_is_new(s) else (200,200,200))
    d.ellipse([cx-34,cy-34,cx+34,cy+34],fill=col,outline=(50,50,50),width=3); d.polygon([(cx-12,cy-16),(cx-12,cy+16),(cx+18,cy)],fill=(255,255,255))
    d.text((cx-26,cy+42),name,font=F(22),fill=s['ink']); return (cx-40,cy-40,cx+40,cy+72)
def v_is_new(s): return s['r']>0
def D02(v):
    im,d,s=frame(v,'演示流程图：储罐系统','DEMO 001'); hsA=hsB=None
    d.line([(120,470),(1480,470)],fill=s['pipe'],width=8 if v=='new' else 6)
    for i,(n,lv) in enumerate([('T-1','2.31'),('T-2','1.08'),('T-3','3.46')]):
        x=200+i*450; tank(d,s,x,200,170,270,n)
        xy=(x+5,520,x+165,566); box(d,s,xy,f'{lv} m'); 
        if n=='T-2': hsA=xy
        r=pump(d,s,x+85,690,f'P-{i+1}',i!=1)
        if i==2: hsB=r
    return im,{'A':[hsA],'B':[hsB]}
def D03(v):
    im,d,s=frame(v,'演示流程图：换热回路','DEMO 002')
    d.line([(150,330),(700,330)],fill=s['pipe'],width=7); d.line([(900,330),(1450,330)],fill=s['pipe'],width=7)
    d.line([(150,620),(700,620)],fill=(60,120,200),width=7); d.line([(900,620),(1450,620)],fill=(60,120,200),width=7)
    hx=(700,250,900,700)
    if s['r']: d.rounded_rectangle(hx,20,fill=s['tank'],outline=(150,155,165),width=3)
    else: d.rectangle(hx,fill=s['tank'],outline=(60,60,60),width=3)
    for k in range(6): y=280+k*70; d.line([(720,y),(880,y+35),(720,y+70)],fill=(120,120,120),width=3)
    d.text((735,705),'换热器 E-1',font=F(24),fill=s['ink'])
    vals=[((180,250,340,296),'进口 85.2 ℃'),((1120,250,1300,296),'出口 61.7 ℃'),((180,540,340,586),'进口 22.4 ℃'),((1120,540,1300,586),'出口 41.9 ℃')]
    for xy,t in vals: box(d,s,xy,t,20)
    valves={}
    for name,cx,cy in [('V-11',450,330),('V-21',1250,620),('V-12',1250,330)]:
        d.polygon([(cx-26,cy-20),(cx-26,cy+20),(cx+26,cy-20),(cx+26,cy+20)],fill=(60,180,90) if name!='V-12' else (255,255,255),outline=(40,40,40))
        d.text((cx-24,cy+28),name,font=F(22),fill=s['ink']); valves[name]=(cx-34,cy-30,cx+34,cy+60)
    return im,{'A':[vals[1][0]],'B':[valves['V-21']]}
def b64(im): buf=io.BytesIO(); im.save(buf,'WEBP',quality=90,method=6); return 'data:image/webp;base64,'+base64.b64encode(buf.getvalue()).decode()
def norm(rs): return [{'x':round(x0/W,4),'y':round(y0/H,4),'w':round((x1-x0)/W,4),'h':round((y1-y0)/H,4)} for x0,y0,x1,y1 in rs]
images={}; screens=[]
SPEC=[('D01','演示目录','演示画面目录',D01,'navigation','打开画面 DEMO-07','打开画面 DEMO-18'),
      ('D02','演示流程图','演示流程图：储罐系统',D02,'reading','点击储罐 T-2 的液位读数','点击泵 P-3'),
      ('D03','演示流程图','演示流程图：换热回路',D03,'reading','点击热侧出口温度读数','点击阀门 V-21')]
for sid,cat,name,fn,tt,pa,pb in SPEC:
    e={'screen_id':sid,'category':cat,'name':name,'images':{},'tasks':{}}; hsv={}
    for v in ('old','new'):
        im,hs=fn(v); k=f'{sid}_{v}'; images[k]=b64(im); e['images'][v]=k; hsv[v]=hs; 
    e['tasks']['A']={'type':tt,'prompt':pa,'hotspots':{v:norm(hsv[v]['A']) for v in hsv}}
    e['tasks']['B']={'type':'device' if sid in ('D02','D03') else tt,'prompt':pb,'hotspots':{v:norm(hsv[v]['B']) for v in hsv}}
    screens.append(e)

def practice_screen():
    im = Image.new('RGB', (W, H), (232, 233, 236)); d = ImageDraw.Draw(im)
    d.text((40, 30), '练习画面 1', font=F(30), fill=(40, 40, 40))
    d.line([(150, 450), (1450, 450)], fill=(60, 140, 120), width=8)
    target = None
    for i, (n, val) in enumerate(zip(['T-1', 'T-2', 'T-3'], ['1.25', '0.84', '2.10'])):
        x = 250 + i * 450
        d.rounded_rectangle([x, 230, x + 160, 450], 30, fill=(200, 204, 210), outline=(90, 90, 90), width=3)
        d.text((x + 45, 320), n, font=F(30), fill=(30, 30, 30))
        d.rectangle([x + 10, 520, x + 150, 560], fill='white', outline=(30, 30, 30), width=2)
        d.text((x + 40, 525), val + ' m', font=F(22), fill=(20, 20, 20))
        if n == 'T-2': target = (x + 10, 520, x + 150, 560)
    return im, target
pim, ptarget = practice_screen(); images['practice_1'] = b64(pim)
cfg = {
    'version': 1,
    'settings': {'timeout_s': 60, 'hit_tolerance_px': 8, 'shuffle_within_block': True, 'rest_s': 30, 'feedback_ms': 300, 'admin_pass': '1234'},
    'consent_text': ('欢迎参加本次界面可用性实验。\n\n这是一个演示。你将看到两组虚构的监控画面，每组 3 道题，请根据题目提示，'
                     '在截图上尽快且准确地点击目标。每组结束后填写两份简短问卷。\n\n本实验只记录点击位置与用时，不记录姓名、学号等个人身份信息，'
                     '数据仅用于科研分析。你可以随时向主试提出停止实验。'),
    'assignment': [{'participant_id': p, 'blocks': b} for p, b in [
        ('P01', [{'version': 'old', 'set': 'A'}, {'version': 'new', 'set': 'B'}]), ('P02', [{'version': 'new', 'set': 'A'}, {'version': 'old', 'set': 'B'}]),
        ('P03', [{'version': 'old', 'set': 'B'}, {'version': 'new', 'set': 'A'}]), ('P04', [{'version': 'new', 'set': 'B'}, {'version': 'old', 'set': 'A'}])]],
    'screens': screens,
    'practice': [{'image': 'practice_1', 'prompt': '点击水箱 T-2 的液位读数', 'hotspots': norm([ptarget])}],
    'preference_screen': 'D02',
}
os.makedirs(os.path.dirname(ARGS.out) or '.', exist_ok=True)
with open(ARGS.out, 'w', encoding='utf-8') as f:
    f.write('const DB_NAME=' + json.dumps(ARGS.db_name) + ';\n')
    f.write('const BUILTIN_IMAGES=' + json.dumps(images) + ';\nconst DEFAULT_CONFIG=' + json.dumps(cfg, ensure_ascii=False, indent=1) + ';\n')
print('wrote', ARGS.out, 'with', len(images), 'images and', len(screens), 'screens')
