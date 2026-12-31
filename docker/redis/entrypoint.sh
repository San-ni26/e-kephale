#!/bin/sh
# e-Kephale — Redis entrypoint
# Generates a hardened config at runtime (password never stored in the image
# nor passed on the process command line) then starts Redis as the redis user.

set -eu

: "${REDIS_PASSWORD:?REDIS_PASSWORD is required}"

umask 077

cat > /tmp/redis.conf <<EOF
bind 0.0.0.0
protected-mode yes
port 6379
requirepass "${REDIS_PASSWORD}"
appendonly yes
appendfsync everysec
save 60 1000
dir /data
maxmemory 256mb
maxmemory-policy allkeys-lru
rename-command FLUSHALL ""
rename-command FLUSHDB ""
rename-command DEBUG ""
rename-command CONFIG ""
rename-command KEYS ""
EOF

exec redis-server /tmp/redis.conf
