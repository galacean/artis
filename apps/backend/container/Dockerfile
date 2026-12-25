FROM node:24-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN npm install --global --no-audit --no-fund @openai/codex@0.174.0
COPY workspace.tgz /opt/artis/workspace.tgz
RUN npm install --global --no-audit --no-fund /opt/artis/workspace.tgz \
 && mkdir -p /workspace
WORKDIR /workspace
CMD ["tail", "-f", "/dev/null"]
