FROM python:3.11-slim

WORKDIR /app

# Install system audio & database runtime libraries
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libsndfile1 \
    libportaudio2 \
    libpq5 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Generate bundled sample WAV fixtures
RUN python scripts/generate_sample_wavs.py

ENV PYTHONUNBUFFERED=1
ENV ENVIRONMENT=production
ENV OPERATING_MODE=DEMONSTRATION
ENV PORT=8000

EXPOSE 8000

CMD ["sh", "-c", "python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port ${PORT:-8000}"]
