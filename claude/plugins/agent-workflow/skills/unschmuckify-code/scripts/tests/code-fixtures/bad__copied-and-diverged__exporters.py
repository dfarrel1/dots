import csv


def export_orders(rows, path):
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "customer", "total"])
        for r in rows:
            if r.get("deleted"):
                continue
            total = round(r["amount"] * 1.2, 2)
            w.writerow([r["id"], r["customer"], total])
    return len(rows)


def export_refunds(rows, path):
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "customer", "total"])
        for r in rows:
            if r.get("deleted"):
                continue
            total = round(r["amount"] * 1.25, 2)
            w.writerow([r["id"], r["customer"], total])
    return len(rows)
