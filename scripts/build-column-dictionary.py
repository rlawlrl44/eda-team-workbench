import gzip, html, json, re, struct, sys, zipfile
from pathlib import Path
with zipfile.ZipFile(sys.argv[1]) as z:
    idx=z.read('en-ko/en-ko.idx')
    data=gzip.decompress(z.read('en-ko/en-ko.dict.dz'))
    attribution=z.read('en-ko/ATTRIBUTION').decode()
out = Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
terms={}
p=0
while p<len(idx):
    q=idx.index(b'\0',p)
    label=idx[p:q].decode().lower().strip()
    start,n=struct.unpack_from('>II',idx,q+1)
    p=q+9
    if not re.fullmatch(r'[a-z][a-z0-9 ]{0,62}',label):
        continue
    senses=[]
    for fragment in re.findall(r'<b>([^<]+)</b>', data[start:start+n].decode()):
        for x in re.split(r'[,;]',html.unescape(fragment)):
            x=' '.join(x.strip().split())
            if not re.search('[가-힣]',x) or len(x)>34 or x in senses:
                continue
            senses.append(x)
            if len(senses)==2: break
        if len(senses)==2: break
    if senses:
        merged=terms.get(label,[])
        terms[label]=list(dict.fromkeys(merged+senses))[:2]
terms={k:' / '.join(v) for k,v in sorted(terms.items())}
for group in ('ab','cd','efg','hijk','lmno','pq','r','s','tu','vwxyz'):
    subset={k:v for k,v in terms.items() if k[0] in group}
    (out/f'en-ko-{group}.mjs').write_text('// Korean headword translations adapted under CC BY-SA 4.0. See ATTRIBUTION.txt.\nexport default '+json.dumps(subset,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
(out/'en-ko.mjs').unlink(missing_ok=True)
(out/'ATTRIBUTION.txt').write_text('English–Korean lookup table (en-ko-*.mjs)\n\nDerived from the KOReader Dicts English → Korean release (2026-09-11).\nhttps://danielgregorini.github.io/koreader-dicts/en/en-ko/\nhttps://github.com/DanielGregorini/koreader-dicts/releases\n\nChanges: StarDict converted to a JavaScript lookup table. Retained Korean translations for Latin-letter headwords, up to two meanings per headword; no example sentences, English glosses or audio.\n\n'+attribution,encoding='utf-8')
print(len(terms))
