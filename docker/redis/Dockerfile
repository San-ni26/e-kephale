FROM redis:7-alpine@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2

# Pre-create the data directory owned by the unprivileged redis user.
RUN mkdir -p /data && chown -R redis:redis /data

COPY docker/redis/entrypoint.sh /usr/local/bin/redis-entrypoint.sh
RUN chmod 0755 /usr/local/bin/redis-entrypoint.sh

USER redis
EXPOSE 6379

ENTRYPOINT ["/usr/local/bin/redis-entrypoint.sh"]
