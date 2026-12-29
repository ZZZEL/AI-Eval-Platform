FROM alpine:3.21
WORKDIR /app
COPY AGENTS.md run.sh ./
COPY skills/ skills/
USER 10001:10001
ENTRYPOINT ["/bin/sh", "/app/run.sh"]
