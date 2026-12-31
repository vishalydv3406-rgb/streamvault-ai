FROM debian:bookworm-slim AS speech
RUN apt-get update && apt-get install -y --no-install-recommends build-essential git cmake ca-certificates curl
WORKDIR /build
RUN curl -fL --retry 3 https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v1.7.6 -o src.tar.gz && tar -xzf src.tar.gz --strip-components=1 && cmake -S . -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF -DWHISPER_BUILD_TESTS=OFF && cmake --build build --target whisper-cli -j2
RUN curl -fL --retry 3 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin' -o tiny.bin && echo '818710568da3ca15689e31a743197b520007872ff9576237bda97bd1b469c3d7  tiny.bin' | sha256sum -c -
FROM node:24-bookworm-slim AS models
WORKDIR /bundle
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates
COPY device/package.json device/assets.mjs device/
RUN npm install --prefix device --no-audit --no-fund --ignore-scripts && node device/assets.mjs
FROM node:24-bookworm-slim AS runtime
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
COPY --from=speech /build/build/bin/whisper-cli /opt/speech/whisper-cli
COPY --from=speech /build/tiny.bin /opt/speech/tiny.bin
ENV SPEECH_CLI=/opt/speech/whisper-cli SPEECH_MODEL=/opt/speech/tiny.bin
RUN espeak -v en-us -s 138 -w /tmp/probe.wav "The sun is a star. The earth moves around the sun. It takes one year to complete the journey." && ffmpeg -loglevel error -f lavfi -i color=c=0x162344:s=640x360:r=15 -i /tmp/probe.wav -shortest -c:v libx264 -pix_fmt yuv420p -c:a aac voice-check.mp4 && ffmpeg -loglevel error -i voice-check.mp4 -ar 16000 -ac 1 /tmp/check.wav && /opt/speech/whisper-cli -m /opt/speech/tiny.bin -l en -t 1 -bs 1 -bo 1 -oj -of /tmp/probe -f /tmp/check.wav && node -e "if(!require('/tmp/probe.json').transcription.length)process.exit(1)"
COPY --from=models /bundle/public/engine ./public/engine
COPY --from=models /bundle/device/node_modules ./device/node_modules
COPY . .
RUN node_modules/.bin/esbuild device/worker.js --bundle --platform=browser --format=esm --minify --outfile=public/engine/worker.js
RUN npm run build && mkdir -p /app/data && chown node:node /app/data
USER node
RUN node tests/transcripts.js
FROM runtime AS verify-device
USER root
RUN apt-get update && apt-get install -y --no-install-recommends chromium && rm -rf /var/lib/apt/lists/*
USER node
RUN node tests/device.mjs
FROM runtime
COPY --from=verify-device /tmp/device-ok /opt/device-ok
EXPOSE 4390
CMD ["node","server.js"]
