#!/usr/bin/env python3
"""Read-only mod metadata audit; does not launch NeoForge or assert runtime compatibility."""
import hashlib, io, json, re, sys, tomllib, zipfile
from pathlib import Path

if len(sys.argv)!=3: raise SystemExit('usage: check-loader.py GAME CLIENT_SHA256')
root=Path(sys.argv[1]); manifest=Path(sys.argv[2]); target='21.1.256'; base='21.1.251'
expected={path:sha for sha,path in (line.split('  ',1) for line in manifest.read_text().splitlines()) if path.startswith('mods/') and path.endswith('.jar')}
observed={f'mods/{p.name}':p for p in (root/'mods').glob('*.jar')}
assert set(observed)==set(expected),(len(observed),len(expected),set(observed)^set(expected))
def sha(path):
    with path.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
for name,p in observed.items():
    assert sha(p)==expected[name],name
# NeoForge dependencies in this exact pack are numeric Maven interval(s).
# Refuse to infer from unknown syntax; plain Maven versions are recommendations,
# not exclusive constraints. Accept absent/empty range as unrestricted.
def cmp(a,b):
    def key(v):
        m=re.fullmatch(r'(\d+(?:\.\d+)*)(-beta)?',v)
        if not m:raise ValueError(v)
        t=list(map(int,m.group(1).split('.')))
        while t and t[-1]==0:t.pop()
        return (t,0 if m.group(2) else 1)
    aa,bb=key(a),key(b);return (aa>bb)-(aa<bb)
def matches(range_, version):
    if not range_:return True
    if re.fullmatch(r'\d+(?:\.\d+)*',range_):return True
    ranges=list(re.finditer(r'([\[(])([^\]\[()]*)([\])])',range_))
    if not ranges or re.sub(r'([\[(])([^\]\[()]*)([\])])','',range_).replace(',','').strip():return None
    try:
        for r in ranges:
            l,mid,h=r.groups()
            if ',' not in mid:
                if l=='[' and h==']' and cmp(version,mid.strip())==0:return True
                continue
            lo,hi=(x.strip() for x in mid.split(',',1))
            if lo and (cmp(version,lo)<0 or (cmp(version,lo)==0 and l=='(')):continue
            if hi and (cmp(version,hi)>0 or (cmp(version,hi)==0 and h==')')):continue
            return True
        return False
    except ValueError:return None
counts={'archives':0,'top':len(observed),'manifest_mismatch':0,'metadata':0,'neo_deps':0,'parse_errors':0}
rows=[]; errors=[]; notable={};
def audit(z,name,depth=0):
    counts['archives']+=1
    for members in (('META-INF/neoforge.mods.toml',) if 'META-INF/neoforge.mods.toml' in z.namelist() else ('META-INF/mods.toml',)):
        if members not in z.namelist():continue
        counts['metadata']+=1
        try:d=tomllib.loads(z.read(members).decode('utf-8-sig'))
        except Exception as e: errors.append([name,members,str(e)]);continue
        for mod in d.get('mods',[]):
            if mod.get('modId') in {'create','sable','aeronautics','simulated','polymorph','emi','jei','kubejs','goingnuclear'}:
                notable[mod['modId']]={'archive':name,'version':mod.get('version'),'dependencies':d.get('dependencies',{}).get(mod['modId'],[])}
        for owner,deps in d.get('dependencies',{}).items():
            for dep in deps:
                if dep.get('modId')!='neoforge':continue
                counts['neo_deps']+=1
                range_=dep.get('versionRange','')
                rows.append({'archive':name,'mod':owner,'type':dep.get('type','required' if dep.get('mandatory',False) else 'optional'),'side':dep.get('side','BOTH'),'range':range_,'baseline':matches(range_,base),'target':matches(range_,target)})
    if depth<3:
        for n in z.namelist():
            if n.startswith('META-INF/jarjar/') and n.endswith('.jar'):
                try:
                    with zipfile.ZipFile(io.BytesIO(z.read(n))) as inner:audit(inner,f'{name}!/{n}',depth+1)
                except Exception as e:errors.append([name,n,str(e)])
for name,p in sorted(observed.items()):
    with zipfile.ZipFile(p) as z:audit(z,name)
counts['parse_errors']=len(errors)
print(json.dumps({'base':base,'target':target,'counts':counts,'required_target_exclusions':[x for x in rows if x['type']=='required' and x['target'] is not True],'all_unknown_or_excluded':[x for x in rows if x['target'] is not True],'metadata_errors':errors,'notable':notable,'range_histogram':{r:sum(x['range']==r for x in rows) for r in sorted(set(x['range'] for x in rows))}},indent=2))
