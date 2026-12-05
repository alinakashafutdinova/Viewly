#!/bin/bash
set -Eeuo pipefail
cd "$(dirname "$0")"
trap 'echo; echo "Ошибка запуска. Проверьте сообщение выше."; read -r -p "Нажмите Enter для выхода..." _ || true' ERR
echo "TALOWN — локальный запуск"
for cmd in node npm python3 curl; do
  command -v "$cmd" >/dev/null || { echo "Не найдена команда $cmd. Установите её и повторите запуск."; exit 1; }
done
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if(a<22||(a===22&&b<13)){console.error("Нужен Node.js 22.13+");process.exit(1)}'
if curl -fsS --max-time 2 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
  echo "На порту 3000 уже работает сервер. Открываю его."
  open http://127.0.0.1:3000
  exit 0
fi
if [[ ! -x .venv/bin/python ]]; then
  python3 -m venv .venv
fi
.venv/bin/python -m pip install -r requirements.txt
npm install --no-audit --no-fund
echo
echo "1 — демо с заказами и администратором (пароль администратора обновляется)"
echo "2 — обычный локальный сайт"
read -r -p "Выберите режим [1]: " mode
case "${mode:-1}" in
  1) args=(scripts/demo.mjs --admin);;
  2) args=(server.mjs);;
  *) echo "Неизвестный режим"; exit 1;;
esac
export HOST=127.0.0.1 PORT=3000 VIEWLY_ORIGIN=http://127.0.0.1:3000 DATABASE_URL=''
env_args=()
if [[ -f .env ]]; then env_args=(--env-file=.env); fi
(
  for ((i=0;i<180;i++)); do
    if curl -fsS --max-time 1 http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
      open http://127.0.0.1:3000
      exit
    fi
    sleep 1
  done
) &
watcher=$!
trap 'kill "$watcher" 2>/dev/null || true' EXIT
echo "Для остановки сервера нажмите Ctrl+C."
node "${env_args[@]}" "${args[@]}"
