#!/usr/bin/env bash
set -euo pipefail

# Usage:
#   Pull secret from AWS Secrets Manager into .env.local:
#     ./scripts/aws-secrets.sh pull [--profile <profile>] [--region <region>]
#
#   Push .env.local back to AWS Secrets Manager:
#     ./scripts/aws-secrets.sh push [--profile <profile>] [--region <region>]

SECRET_NAME="helm/dev"
ENV_FILE=".env"

usage() {
  echo "Usage:"
  echo "  $0 pull [--profile <profile>] [--region <region>]"
  echo "  $0 push [--profile <profile>] [--region <region>]"
  exit 1
}

if [[ $# -lt 1 ]]; then
  usage
fi

ACTION="$1"
shift 1

AWS_ARGS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --profile)
      AWS_ARGS+=(--profile "$2")
      shift 2
      ;;
    --region)
      AWS_ARGS+=(--region "$2")
      shift 2
      ;;
    *)
      echo "Unknown option: $1"
      usage
      ;;
  esac
done

pull_secret() {
  echo "Pulling secret '$SECRET_NAME' from AWS Secrets Manager..."

  SECRET_JSON=$(aws secretsmanager get-secret-value \
    --secret-id "$SECRET_NAME" \
    "${AWS_ARGS[@]}" \
    --query 'SecretString' \
    --output text)

  # Convert JSON key-value pairs to KEY=VALUE .env format
  echo "$SECRET_JSON" | python3 -c "
import json, sys
data = json.load(sys.stdin)
for key, value in data.items():
    print(f'{key}={value}')
" > "$ENV_FILE"

  echo "Written to $ENV_FILE ($(wc -l < "$ENV_FILE" | tr -d ' ') variables)"
}

push_secret() {
  if [[ ! -f "$ENV_FILE" ]]; then
    echo "Error: $ENV_FILE not found"
    exit 1
  fi

  echo "Pushing $ENV_FILE to secret '$SECRET_NAME'..."

  # Convert KEY=VALUE lines to JSON object
  SECRET_JSON=$(python3 -c "
import json, sys

data = {}
for line in open('$ENV_FILE'):
    line = line.strip()
    if not line or line.startswith('#'):
        continue
    key, _, value = line.partition('=')
    # Strip surrounding quotes if present
    if (value.startswith('\"') and value.endswith('\"')) or \
       (value.startswith(\"'\") and value.endswith(\"'\")):
        value = value[1:-1]
    data[key] = value

print(json.dumps(data))
")

  aws secretsmanager put-secret-value \
    --secret-id "$SECRET_NAME" \
    "${AWS_ARGS[@]}" \
    --secret-string "$SECRET_JSON"

  echo "Secret '$SECRET_NAME' updated."
}

case "$ACTION" in
  pull)
    pull_secret
    ;;
  push)
    push_secret
    ;;
  *)
    usage
    ;;
esac
