import {
  type DeployClient,
  type Deployment,
  type DeploymentConfig,
  ShipnookError,
} from "shipnook";
import type {
  Hosting,
  HostingInput,
  HostingResult,
} from "../application/ports.ts";
import { HTTP_STATUS, STARTER_IMAGE } from "../constants.ts";

const NEXT = "/node_modules/next/dist/bin/next";
const MAX_LOG = 8_000;

const configFor = (services: readonly string[]): DeploymentConfig => ({
  kind: "server",
  image: STARTER_IMAGE,
  build: `node ${NEXT} build`,
  start: ["node", NEXT, "start"],
  services,
});

function resultOf({ status, failure }: Deployment): HostingResult {
  if (status === "ready") return "ready";
  if (failure === "did_not_start") return "did_not_start";
  const isBuild = failure === "build_failed" || failure === "build_timed_out";
  return isBuild ? "build_failed" : "hosting_unavailable";
}

const isMissing = (error: unknown) =>
  error instanceof ShipnookError && error.status === HTTP_STATUS.notFound;

/** Publishes with a shipnook server, from the image the preview ran in. */
export class DeployHosting implements Hosting {
  readonly #client: DeployClient;

  constructor(client: DeployClient) {
    this.#client = client;
  }

  async claim(slug: string): Promise<boolean> {
    try {
      await this.#client.getApp(slug);
      return false;
    } catch (error) {
      if (!isMissing(error)) throw error;
      await this.#client.ensureApp(slug);
      return true;
    }
  }

  async publish({ slug, archive, values, services }: HostingInput) {
    for (const [name, value] of Object.entries(values)) {
      await this.#client.setValue(slug, name, value);
    }
    const { id } = await this.#client.createDeployment(slug, {
      config: configFor(services),
      production: true,
    });
    await this.#client.sendFiles(id, archive);
    let log = "";
    const deployment = await this.#client.wait(id, {
      onOutput: (text) => {
        log = `${log}${text}`.slice(-MAX_LOG);
      },
    });
    const { url } = await this.#client.getApp(slug);
    return { result: resultOf(deployment), url, log };
  }

  async remove(slug: string): Promise<void> {
    try {
      await this.#client.deleteApp(slug);
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }
}
