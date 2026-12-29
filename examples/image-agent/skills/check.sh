#!/bin/sh
set -eu
test -s /input/task.json
test -w /workspace
test -w /output
