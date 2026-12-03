from abc import ABC, abstractmethod


class Sink(ABC):
    @abstractmethod
    def write(self, record):
        ...


class FileSink(Sink):
    def __init__(self, path):
        self.path = path

    def write(self, record):
        with open(self.path, "a") as f:
            f.write(record + "\n")


class BlobSink(Sink):
    def __init__(self, client):
        self.client = client

    def write(self, record):
        self.client.append(record)
