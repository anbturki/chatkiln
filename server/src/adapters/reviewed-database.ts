import type { DatabaseClient, SchemaDifference } from "pgorchard";
import type { AppDatabase, Proposal } from "../application/ports.ts";
import { sqlWarnings } from "../application/sql-warnings.ts";

const MAIN = "main";
const PAGE = 100;

/** What the owner of the tables gives the app's login by default: rows, and nothing else. */
const ROW_GRANTS = ["DELETE, INSERT, SELECT, UPDATE", "SELECT, USAGE"];

const placeOf = ({ schema, table, name }: SchemaDifference) =>
  [schema, table, name].filter((part) => part !== null).join(".");

const changeText = (difference: SchemaDifference) =>
  `${difference.change} ${difference.kind.replace("_", " ")} ${placeOf(difference)}`;

/** One app's database behind a pgorchard server. */
export class ReviewedDatabase implements AppDatabase {
  readonly appUrl: string;
  readonly #client: DatabaseClient;
  readonly #appRole: string;

  constructor(client: DatabaseClient, appUrl: string) {
    this.#client = client;
    this.appUrl = appUrl;
    this.#appRole = decodeURIComponent(new URL(appUrl).username);
  }

  #isRowGrant(difference: SchemaDifference): boolean {
    const { change, kind, name, after } = difference;
    return (
      change === "added" &&
      kind === "grant" &&
      name === this.#appRole &&
      ROW_GRANTS.some((grant) => after === `${placeOf(difference)}: ${grant}`)
    );
  }

  async appliedSql(): Promise<readonly string[]> {
    const applied: { version: number; sql: string }[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.#client
        .branch(MAIN)
        .migrations({ limit: PAGE, cursor });
      applied.push(...page.data);
      cursor = page.next_cursor ?? undefined;
    } while (cursor !== undefined);
    return applied.sort((a, b) => a.version - b.version).map(({ sql }) => sql);
  }

  async propose(name: string, sql: string): Promise<Proposal> {
    const made = await this.#client.branch(MAIN).propose({ name, sql });
    // Every new table comes with these. Warning of them each time would hide the warnings that matter.
    const expected = made.changes.filter((change) => this.#isRowGrant(change));
    const expectedDetails = new Set(
      expected.map((change) => `The grant ${placeOf(change)} is added.`),
    );
    return {
      id: made.id,
      checksum: made.checksum,
      sql: made.sql,
      changes: made.changes
        .filter((change) => !expected.includes(change))
        .map(changeText),
      warnings: [
        ...sqlWarnings(made.sql),
        ...made.warnings
          .map(({ detail }) => detail)
          .filter((detail) => !expectedDetails.has(detail)),
      ],
      error: made.check_error,
    };
  }

  async apply(id: string, checksum: string): Promise<void> {
    const operation = await this.#client.proposals.apply(id, {
      checksum,
      confirm: true,
    });
    await this.#client.operations.wait(operation);
  }

  discard(id: string): Promise<void> {
    return this.#client.proposals.discard(id);
  }
}
