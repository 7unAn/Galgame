#!/bin/bash
# 双击打开换声工具。关掉这个窗口就会退出。
cd "$(dirname "$0")" || exit 1
for py in ../tools/gpt-sovits/{.venv,venv,env,*/.venv,*/venv}/bin/python /opt/homebrew/bin/python3 /usr/local/bin/python3 python3; do
  command -v "$py" >/dev/null 2>&1 && "$py" -c 'import sys; sys.exit(sys.version_info < (3, 9))' >/dev/null 2>&1 && exec "$py" tools/voice-studio/app.py "$@"
done
echo "没有找到 Python 3.9 或更新的版本。可以在 https://www.python.org/downloads/ 安装后再双击一次。"
read -r -p "按回车关闭"
