import { randomBytes } from "node:crypto";
import type { ChosenModel } from "./ask-model.ts";
import type { Isolation } from "./isolation.ts";
import { SCRIPTED } from "./model-provider.ts";
import { COMMAND, VERSION } from "./product.ts";

export interface Places {
  readonly ports: {
    readonly page: number;
    readonly preview: number;
    readonly apps: number;
  };
  readonly pageUrl: string;
  readonly previewUrl: string;
  readonly appsUrl: string;
  /** Whether it is opened at other names than those of this machine. */
  readonly needsProxy: boolean;
}

export interface Plan {
  readonly project: string;
  readonly places: Places;
  readonly isolation: Isolation;
  /** Empty for the usual place. */
  readonly socket: string;
  readonly model: ChosenModel | null;
}

const REGISTRY = "ghcr.io/anbturki";
const random = (bytes: number) => randomBytes(bytes).toString("hex");

function modelLines(model: ChosenModel | null): string {
  const url = model?.url ?? "";
  const origins = url === "" ? "" : new URL(url).origin;
  return `# The scripted stand-in answers until you name a model. For a real one, empty
# COMPOSE_PROFILES, fill in the lines below it and run \`${COMMAND} start\` with this folder.
COMPOSE_PROFILES=${model === null ? SCRIPTED : ""}
MODEL_NAME=${model?.name ?? ""}
# anthropic, openai or openai-compatible. The last one needs MODEL_PROVIDER_URL.
MODEL_PROVIDER=${model?.provider ?? ""}
MODEL_PROVIDER_KEY='${model?.key ?? ""}'
MODEL_PROVIDER_URL=${url}
# A model server on your own network is reached only when its origin is here.
MODELS_PRIVATE_ORIGINS=${origins}
# Stops the model when this much was spent in a month.
MODEL_MONTHLY_USD=${model?.monthlyUsd ?? ""}`;
}

export function envText({
  project,
  places,
  isolation,
  socket,
  model,
}: Plan): string {
  const { ports, pageUrl, previewUrl, appsUrl } = places;
  return `# What you sign in with. Change it to your own if you like: at least 12 characters.
BUILDER_PASSWORD=${random(12)}

${modelLines(model)}

# Tells this install apart from others. Its containers and data go by this name: do not change it.
COMPOSE_PROJECT_NAME=${project}
INSTALL=${project}

BUILDER_IMAGE=${REGISTRY}/chatkiln:${VERSION}
STARTER_IMAGE=${REGISTRY}/chatkiln-starter:${VERSION}

BUILDER_PORT=${ports.page}
PREVIEW_PORT=${ports.preview}
APPS_PORT=${ports.apps}
BUILDER_URL=${pageUrl}
BUILDER_PREVIEW_URL=${previewUrl}
DEPLOY_BASE_URL=${appsUrl}

ISOLATION=${isolation}
# Where the socket of Docker is. Empty: /var/run/docker.sock
DOCKER_SOCKET=${socket}
SANDBOX_API_KEY=${random(32)}
SANDBOX_SIGNING_SECRET=${random(32)}
DEPLOY_API_KEY=${random(32)}
DEPLOY_ENCRYPTION_KEY=${random(32)}
MODELS_ADMIN_KEY=${random(32)}
MODELS_ENCRYPTION_KEY=${random(32)}
MODELS_DB_PASSWORD=${random(24)}
POSTGRES_PASSWORD=${random(24)}

# For apps that keep rows. Take the # away to give the first such app a Postgres.
# COMPOSE_FILE=compose.yaml:compose.database.yaml
DATABASES_ADMIN_KEY=${random(32)}
APP_DB_PASSWORD=${random(24)}
OWNER_DB_PASSWORD=${random(24)}
MANAGER_DB_PASSWORD=${random(24)}
LOADER_DB_PASSWORD=${random(24)}
`;
}
