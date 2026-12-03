def parse_line(line):
    fields = line.split(",")
    print(f"{fields=}")
    return {"name": fields[0], "size": int(fields[1])}
