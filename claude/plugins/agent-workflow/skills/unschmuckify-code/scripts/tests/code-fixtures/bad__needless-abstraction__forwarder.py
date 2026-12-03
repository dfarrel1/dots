import json


def parse_config(text):
    return json.loads(text)


def load_settings(text):
    return parse_config(text)
