import json,sys
def add(entries):
    p='features.json'
    d=json.load(open(p,encoding='utf-8'))
    ids={f['id'] for f in d['features']}
    for e in entries:
        if e['id'] in ids:
            d['features']=[e if f['id']==e['id'] else f for f in d['features']]
        else: d['features'].append(e)
    json.dump(d,open(p,'w',encoding='utf-8'),ensure_ascii=False,indent=2)
    open(p,'a',encoding='utf-8').write('\n')
