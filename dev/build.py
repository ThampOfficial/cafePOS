import re,os,shutil,sys
# สร้างหน้าลองเล่น (dev/site): เอาโค้ดจริงมารันกับ Google Sheet จำลองในเบราว์เซอร์
W=os.path.dirname(os.path.abspath(__file__))+'/'; A=W+'../apps-script/'; out=W+'site/'
os.makedirs(out,exist_ok=True)
code=open(A+'Code.gs').read()
names=[n for n in re.findall(r'^function\s+([A-Za-z0-9_]+)\s*\(',code,re.M) if not n.endswith('_')]
srv='function makeServer(G) {\n  const { SpreadsheetApp, PropertiesService, CacheService, LockService, Utilities, ScriptApp, MailApp, DriveApp, HtmlService } = G;\n'+code+'\n'+open(W+'seed.js').read()+'\n  return { '+', '.join(names+['__seed'])+' };\n}\n'
open(out+'backend.js','w').write(open(W+'gas.js').read()+'\n'+srv+open(W+'demo-glue.js').read())
bad=0
for src,dst in [('Index','pos'),('Order','order'),('Kitchen','kitchen'),('Board','board')]:
    h=open(A+src+'.html').read()
    # HtmlService มีบั๊กตัดข้อความหลัง // ในสตริงแบบ backtick ห้ามมี
    js=h[h.rindex('<script>')+8:h.rindex('</script>')]
    i=0;depth=0
    for m in re.finditer(r'`(?:\\.|[^`\\])*`',js,re.S):
        t=m.group(0)
        if '//' in t: print('พบ // ใน template:',src,t[:80].replace('\n',' ')); bad+=1
    h=h.replace('<meta charset="utf-8">','<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<title>'+{'pos':'หน้าร้าน','order':'มือถือลูกค้า','kitchen':'จอครัว','board':'จอเรียกคิว'}[dst]+'</title>\n<script src="backend.js"></script>',1)
    open(out+dst+'.html','w').write(h)
os.makedirs(out+'code',exist_ok=True)
for n,f in (('Code','Code.gs'),('Index','Index.html'),('Order','Order.html'),('Kitchen','Kitchen.html'),('Board','Board.html')): shutil.copy(A+f,out+'code/'+n+'.txt')
shutil.copy(W+'hub.html',out+'index.html')
print('built', len(names),'functions', 'bad' if bad else 'clean')
