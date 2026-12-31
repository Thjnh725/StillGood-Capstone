#!/bin/sh
set -eu
# Azure Oryx activates its Linux environment before this command runs.
# Keep one worker: catalog synchronization currently has an in-process lock.
exec python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1
