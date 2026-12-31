FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg tesseract-ocr python3 python3-pil fonts-dejavu-core espeak python3-venv && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
ARG WHISPER=0
RUN if [ "$WHISPER" = "1" ]; then python3 -m venv /opt/stt && /opt/stt/bin/pip install --no-cache-dir faster-whisper; fi
ENV HOST=0.0.0.0 FFMPEG=/usr/bin/ffmpeg PYTHON=/opt/stt/bin/python
COPY scripts/lessons.py scripts/package-samples.js scripts/
COPY example/*.vtt example/
COPY db.js worker.js remote.js ./
RUN python3 scripts/lessons.py && node scripts/package-samples.js && rm -rf /app/build-queue
RUN mkdir -p /tmp/lessons && cp -r 'example/Deadlock prevention' /tmp/lessons/0 && cp -r 'example/Inside TCP' /tmp/lessons/1 && cp -r 'example/Scope & closures' /tmp/lessons/2 && tar --exclude=info.json -cf /app/public-lessons.tar -C /tmp/lessons 0 1 2 && rm -rf /tmp/lessons
RUN ffmpeg -loglevel error -i 'example/Inside TCP.mp4' -t 4 -c copy demo-clip.mp4
COPY cloud/package.json ./cloud/
RUN npm install --prefix cloud --omit=dev --no-audit --no-fund --ignore-scripts
COPY . .
RUN npm run build && mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 4390
CMD ["node","server.js"]
