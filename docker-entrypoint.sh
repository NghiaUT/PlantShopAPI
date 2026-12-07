#!/bin/sh
set -e

# Chạy database migrations trước khi khởi động app
echo "Running database migrations before starting..."
npm run migration:run

# Chạy seed data idempotent nếu AUTO_SEED = true
if [ "$AUTO_SEED" = "true" ]; then
    echo "Seeding database..."
    # seed sẽ được thực hiện ở T-116
    # npm run seed 
fi

# Khởi động ứng dụng
exec node dist/main.js
