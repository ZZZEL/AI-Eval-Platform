#!/bin/sh
set -eu
sh /app/skills/check.sh
cp /input/task.json /workspace/request.json
mkdir -p /output/artifacts
printf 'Input received.\n' > /output/artifacts/receipt.txt
printf '%s\n' '{"event":"task_received"}' > /output/trace.jsonl
printf '%s\n' '{"final_answer":"已读取任务并生成回执。"}' > /output/result.json
