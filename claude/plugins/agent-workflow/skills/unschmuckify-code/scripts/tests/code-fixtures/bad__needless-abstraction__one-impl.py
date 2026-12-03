from abc import ABC, abstractmethod


class Notifier(ABC):
    @abstractmethod
    def send(self, msg):
        ...


class EmailNotifier(Notifier):
    def send(self, msg):
        smtp_send(msg)
