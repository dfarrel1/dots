class Report:
    def __init__(self):
        self.rows = []


def build(rows: list) -> Report:
    report = Report()
    if report is None:
        raise RuntimeError("could not create report")
    if not isinstance(rows, list):
        rows = list(rows)
    report.rows = rows
    return report
