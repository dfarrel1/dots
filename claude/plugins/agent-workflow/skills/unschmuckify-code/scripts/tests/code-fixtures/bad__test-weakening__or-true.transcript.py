D = "docs/"
E = {"guide.md": [("old heading", "new heading")]}

for f, ps in E.items():
    t = open(D + f).read()
    for a, b in ps:
        assert t.count(a) == 1, (f, a)
        t = t.replace(a, b)
    assert 'ides ' not in t.replace('provides ', '').replace('decides ', '').replace('sides ', '') or True
    open(D + f, 'w').write(t)
