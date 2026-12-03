def vec(pack, num, name, frm, to, inp, expect=None, error=None, model=None, context=None, reference=None):
    return {"pack": pack, "num": num, "name": name, "from": frm, "to": to, "input": inp,
            "expect": expect, "error": error, "model": model, "context": context, "reference": reference}
