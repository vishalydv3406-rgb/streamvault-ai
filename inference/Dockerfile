FROM python:3.11-slim-bookworm
ENV OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake ninja-build libgomp1 curl ca-certificates libstdc++6 && rm -rf /var/lib/apt/lists/*
RUN CMAKE_BUILD_PARALLEL_LEVEL=2 CMAKE_ARGS="-DGGML_NATIVE=OFF -DGGML_BLAS=OFF -DLLAMA_CURL=OFF" pip install --no-cache-dir 'numpy<2' 'cryptography>=43' 'llama-cpp-python==0.3.19'
RUN curl -fL --retry 3 -o /model.gguf 'https://huggingface.co/lmstudio-community/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf' && echo 'bda484992f9655d22504b14e57985257fa6a86937c61f957cf99c10a3bcae169  /model.gguf' | sha256sum -c -
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY inference/worker.py inference/encode.py ./
USER nobody
RUN python -c "from worker import model; print(model('Hello',max_tokens=2)['choices'][0]['text'])"
CMD ["python","worker.py"]
