# Builds the anonymised complaint corpus from locally saved public pages. Raw pages and corpus stay in ~/shesh-study (never in the repo).
import re, json, html, random
from collections import Counter
def anon(t):
    t=re.sub(r'[\w.+-]+@[\w-]+\.[\w.]+','[email]',t)
    t=re.sub(r'(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{9}(?!\d)','[phone]',t)
    t=re.sub(r'(?<!\d)\d{12}(?!\d)','[uan]',t)
    t=re.sub(r'(?<!\d)\d{9,18}(?!\d)','[number]',t)
    t=re.sub(r'\b[A-Z]{5}\d{5,}\b','[pf-account]',t)
    t=re.sub(r'\b(?:regards|thanks|thank you|thanking you|sincerely)\b[\s,.:-]*[A-Za-z .]{0,40}$','[sign-off]',t,flags=re.I)
    t=re.sub(r'\b(this is|i am|i\'m|my name is|myself)\s+[A-Z][a-z]+(\s+[A-Z][a-z]+)?\b',lambda m:m.group(1)+' [name]',t,flags=0)
    t=re.sub(r'\s*Reply\s*$','',t)
    return t.strip()
def clean(s): return re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>',' ',s))).strip()
out=[]
# source 1: hrcabin (WordPress default markup)
h=open('raw/hrcabin-1.html',encoding='utf-8',errors='ignore').read()
for m in re.finditer(r'<li\b([^>]*)>',h):
    a=m.group(1); im=re.search(r'id="comment-(\d+)"',a); cm=re.search(r'class="([^"]*)"',a)
    if not im or not cm or 'depth-1' not in cm.group(1): continue
    seg=h[m.end():m.end()+20000]
    tm=re.search(r'class="comment-content"[^>]*>(.*?)</div>',seg,re.S); au=re.search(r'class="fn"[^>]*>(.*?)</cite>',seg,re.S); dt=re.search(r'datetime="([^"]+)"',seg)
    if not tm: continue
    author=clean(au.group(1)) if au else ''
    if author in ('Rajesh','Rajesh M'): continue
    out.append({'src':'hrcabin','id':'h'+im.group(1),'date':dt.group(1)[:10] if dt else None,'text':anon(clean(tm.group(1)))})
# source 2: basunivesh (Astra theme markup)
h=open('raw/basunivesh-1.html',encoding='utf-8',errors='ignore').read()
for m in re.finditer(r'<li\b([^>]*)>',h):
    a=m.group(1); im=re.search(r'id="li-comment-(\d+)"',a); cm=re.search(r'class="([^"]*)"',a)
    if not im or not cm or 'depth-1' not in cm.group(1) or 'bypostauthor' in cm.group(1): continue
    seg=h[m.end():m.end()+20000]
    tm=re.search(r'class="ast-comment-content[^"]*"[^>]*>(.*?)<div class="ast-comment-edit-reply-wrap',seg,re.S); dt=re.search(r'datetime="([^"]+)"',seg)
    if not tm: continue
    out.append({'src':'basunivesh','id':'b'+im.group(1),'date':dt.group(1)[:10] if dt else None,'text':anon(clean(tm.group(1)))})
out=[o for o in out if len(o['text'])>=15]
json.dump(out,open('corpus.json','w'),ensure_ascii=False,indent=0)
c=Counter(o['src'] for o in out); d=sorted(o['date'] for o in out if o['date'])
print('posts',len(out),dict(c),'dates',d[0],'→',d[-1])
hing=sum(1 for o in out if re.search(r'\b(nahi|hai|mera|mere|paisa|paise|kya|kab|aaya|hua)\b',o['text'],re.I))
deva=sum(1 for o in out if re.search(r'[ऀ-ॿ]',o['text']))
print('Hinglish-looking',hing,'Devanagari',deva)
random.seed(5)
for o in random.sample(out,5): print('-',o['src'],o['date'],o['text'][:170])
