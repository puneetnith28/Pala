#!/usr/bin/env bash
# The local AWS stack: DynamoDB Local in Docker plus the Lambda + HTTP API emulated by
# `sam local start-api`. Nothing is deployed and no AWS account is used: every AWS client here
# gets the dummy credentials "local", so real keys never reach a container.
#
#   npm run aws:local          # start DynamoDB Local, create the table, build, then serve the API on :3002
#   npm run aws:local:smoke    # in another terminal: hit the routes and check DynamoDB Local
#   npm run aws:local:down     # stop DynamoDB Local and remove its network (keeps the data volume)
#   npm run aws:local:down -- --purge   # also delete the stored data (the pala-ddb-local volume)
#
# Needs Docker (running) and AWS SAM CLI. Ctrl-C stops the API; DynamoDB Local keeps running.
set -euo pipefail

NETWORK=pala-local
DDB=pala-ddb
VOLUME=pala-ddb-local
API_PORT="${PALA_LOCAL_API_PORT:-3002}"
DDB_PORT="${PALA_LOCAL_DDB_PORT:-8000}"
# A local-only device key (not a secret): the smoke test signs its readings with it.
DEVICE_KEYS="${PALA_LOCAL_DEVICE_KEYS:-sim-farrukhabad:local-sam-device-key}"
# Local-only read key (not a secret); the smoke test sends the same default.
READ_KEY="${PALA_LOCAL_READ_KEY:-local-sam-read-key}"

export AWS_ACCESS_KEY_ID=local AWS_SECRET_ACCESS_KEY=local AWS_REGION=us-east-1 SAM_CLI_TELEMETRY=0
unset AWS_PROFILE AWS_SESSION_TOKEN

say() { printf '[aws-local] %s\n' "$*"; }
need() { command -v "$1" >/dev/null 2>&1 || { say "missing: $1 ($2)"; exit 1; }; }

start_ddb() {
  docker info >/dev/null 2>&1 || { say 'Docker is not running'; exit 1; }
  docker network inspect "$NETWORK" >/dev/null 2>&1 || docker network create "$NETWORK" >/dev/null
  if [ "$(docker inspect -f '{{.State.Running}}' "$DDB" 2>/dev/null)" != "true" ]; then
    docker rm -f "$DDB" >/dev/null 2>&1 || true
    # -sharedDb: one database whatever the credentials or region; -dbPath on a named volume, so
    # the data survives restarts of the container. Runs as root, as in AWS's own compose example,
    # so it can write to the volume.
    docker run -d --name "$DDB" --network "$NETWORK" --user root -p "$DDB_PORT:8000" \
      -v "$VOLUME:/home/dynamodblocal/data" amazon/dynamodb-local \
      -jar DynamoDBLocal.jar -sharedDb -dbPath /home/dynamodblocal/data >/dev/null
  fi
  for _ in $(seq 1 30); do
    curl -s -o /dev/null "http://localhost:$DDB_PORT" && break
    sleep 1
  done
  say "DynamoDB Local on http://localhost:$DDB_PORT (container $DDB, volume $VOLUME)"
  AWS_ENDPOINT_URL="http://localhost:$DDB_PORT" npx tsx scripts/create-table.ts
}

build() {
  npm run -s build:lambda
  sam build --region us-east-1 >/dev/null
  say 'built: services/api/dist/lambda.cjs and .aws-sam/build'
}

serve() {
  say "API (sam local start-api) on http://localhost:$API_PORT; Ctrl-C to stop"
  exec sam local start-api --region us-east-1 --port "$API_PORT" --docker-network "$NETWORK" \
    --warm-containers EAGER \
    --parameter-overrides "DdbEndpoint=http://$DDB:8000 SecretsSource=parameters Speech=placeholder AudioStore=tmp ReadApiKey=$READ_KEY DeviceApiKeys=$DEVICE_KEYS"
}

case "${1:-up}" in
  up)
    need docker 'https://docs.docker.com/engine/install/'
    need sam 'https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html'
    start_ddb
    build
    serve
    ;;
  api) build; serve ;;
  down)
    docker rm -f "$DDB" >/dev/null 2>&1 && say "stopped $DDB" || say "$DDB was not running"
    docker network rm "$NETWORK" >/dev/null 2>&1 || true
    if [ "${2:-}" = "--purge" ]; then
      docker volume rm "$VOLUME" >/dev/null 2>&1 && say "deleted volume $VOLUME" || say "no volume $VOLUME"
    else
      say "kept volume $VOLUME (add --purge to delete the stored data)"
    fi
    ;;
  *) say 'usage: aws-local.sh up | api | down [--purge]'; exit 1 ;;
esac
