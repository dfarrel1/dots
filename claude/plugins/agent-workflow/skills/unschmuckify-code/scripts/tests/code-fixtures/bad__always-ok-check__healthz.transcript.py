import os

import sources


def handler(request):  # Cloud Run functions HTTP entry point
    if request.path == "/healthz":
        return ("ok", 200, {"Content-Type": "text/plain"})
    customer = sources.Customer.load(os.environ["CUSTOMER_CONFIG"])
    return customer.render(request)
