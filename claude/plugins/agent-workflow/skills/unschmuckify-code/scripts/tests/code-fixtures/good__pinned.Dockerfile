FROM python:3.12.7-slim@sha256:af4e85f1cac90dd3771e47292ea7c8a9830abfabbe4faa5c53f158854c2e819d AS build
WORKDIR /app
COPY requirements.txt .
RUN pip install --require-hashes -r requirements.txt
FROM build
COPY . .
CMD ["python", "-m", "app"]
