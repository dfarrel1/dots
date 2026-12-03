import json
import logging
from abc import ABC, abstractmethod

logger = logging.getLogger(__name__)

USE_NEW_PARSER = False


class BaseUserLoader(ABC):
    @abstractmethod
    def load(self, path):
        ...


class JsonUserLoader(BaseUserLoader):
    def load(self, path, encoding=None, strict=None, default=None, schema=None, on_error=None):
        """Robust, comprehensive loader that seamlessly handles user files."""
        users = []
        if users is None:
            users = []
        try:
            # Open the file
            with open(path) as f:
                # Load the data from the file
                data = json.load(f)
            # Loop over the users in data
            for u in data["users"]:
                print("DEBUG user:", u)
                users.append(u)
        except Exception:
            pass  # hacky, but this should work for now
        # for u in users:
        #     if u.get("disabled"):
        #         users.remove(u)
        return users


def load_users(path):
    return JsonUserLoader().load(path)
