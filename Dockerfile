
FROM node:22-bookworm-slim

WORKDIR /workspace

# Install Python and Unicode fonts
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        python3 \
        python3-pip \
        python3-venv \
        fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js dependencies
COPY package*.json ./

RUN npm ci --omit=dev

# Install Python dependencies
COPY requirements.txt ./

RUN python3 -m venv /opt/venv && \
    /opt/venv/bin/pip install \
        --no-cache-dir \
        -r requirements.txt

# Use virtual environment Python
ENV PATH="/opt/venv/bin:$PATH"

# Copy application
COPY . .

# Check Python and PyMuPDF
RUN python -c "import pymupdf; print('PyMuPDF OK:', pymupdf.VersionBind)"

# Check Unicode font
RUN test -f /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf

CMD ["node", "src/server.js"]
