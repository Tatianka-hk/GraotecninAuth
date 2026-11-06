FROM node:22-bookworm-slim

WORKDIR /workspace

# Install Python
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    python3 python3-pip python3-venv && \
    rm -rf /var/lib/apt/lists/*

# Install Node.js dependencies
COPY package*.json ./
RUN npm ci --omit=dev

# Install Python dependencies
COPY requirements.txt ./

RUN python3 -m venv /opt/venv

RUN /opt/venv/bin/pip install \
    --no-cache-dir -r requirements.txt

ENV PATH="/opt/venv/bin:$PATH"

# Copy application
COPY . .

# Check Python
RUN python -c "import pymupdf; print('PyMuPDF OK')"

CMD ["node", "src/server.js"]