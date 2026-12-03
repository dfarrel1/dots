def render(rows):
    out = []
    for r in rows:
        if False:
            out.append(f"<tr class='debug'>{r}</tr>")
        out.append(f"<tr>{r}</tr>")
    return out
