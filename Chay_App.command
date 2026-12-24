#!/bin/bash
cd "$(dirname "$0")" || exit 1
echo "Thu muc du an: $(pwd)"

if [ -d ".git" ]; then
  echo "Dang dong bo code tu GitHub..."
  git pull --ff-only origin main || echo "Bo qua git pull."
fi

OLD_PIDS=$(lsof -nP -iTCP:3000 -sTCP:LISTEN -t 2>/dev/null)
if [ -n "$OLD_PIDS" ]; then
  echo "Dang tat server cu (PID: $OLD_PIDS)..."
  kill -9 $OLD_PIDS 2>/dev/null
  sleep 0.5
fi

echo "Dang khoi dong Local C++ Runner..."
python3 server.py &
SERVER_PID=$!

for i in $(seq 1 10); do
  if curl -sf http://127.0.0.1:3000/health >/dev/null 2>&1; then
    echo "Server da san sang! Dang mo giao dien..."
    open "https://leuyvu123456.github.io/cham-bai-cpp/"
    break
  fi
  sleep 0.5
done

wait "$SERVER_PID"
echo ""
echo "Server da dung!"
read -r -p "Nhan Enter de dong cua so..."
