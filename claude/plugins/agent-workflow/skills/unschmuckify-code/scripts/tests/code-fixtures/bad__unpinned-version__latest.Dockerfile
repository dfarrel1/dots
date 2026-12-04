FROM python:latest
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
RUN curl -fsSL https://get.example.com/install.sh | sh
COPY . .
CMD ["python", "-m", "app"]
