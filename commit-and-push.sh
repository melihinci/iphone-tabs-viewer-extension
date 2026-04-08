#!/bin/bash

set -e  # hata olursa dur

echo "🔍 Değişiklikler kontrol ediliyor..."

# staged yoksa otomatik stage et
if [ -z "$(git diff --cached)" ]; then
  echo "📦 Staged değişiklik yok, otomatik ekleniyor..."
  git add .
fi

# commit message üret (fallback)
DEFAULT_MSG="update: auto commit $(date '+%Y-%m-%d %H:%M')"

# eğer codex varsa kullan
if command -v codex &> /dev/null
then
  echo "🤖 Codex commit message oluşturuyor..."
  MSG=$(codex exec "generate a short conventional commit message for these changes" || echo "$DEFAULT_MSG")
else
  MSG="$DEFAULT_MSG"
fi

echo "📝 Commit mesajı: $MSG"

git commit -m "$MSG"

echo "🚀 Push ediliyor..."
git push

echo "✅ DONE"
