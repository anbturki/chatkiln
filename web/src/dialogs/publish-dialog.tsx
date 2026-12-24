import type { App, DatabaseProposal, Version } from "chatkiln";
import { ExternalLinkIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { close, PARAM } from "@/lib/address.ts";
import { api } from "@/lib/api.ts";
import { useWork } from "@/lib/use-work.ts";
import { visible } from "@/lib/visible.ts";
import { PUBLISH_FAILURE_TEXT } from "@/lib/words.ts";
import { Failure } from "@/notices.tsx";

function Listing({ label, children }: { label: string; children: string }) {
  return (
    <section
      aria-label={label}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolled box must be reachable by keyboard
      tabIndex={0}
      className="max-h-60 overflow-auto rounded-md bg-muted p-2"
    >
      <pre className="font-mono text-xs whitespace-pre-wrap wrap-anywhere">
        {children}
      </pre>
    </section>
  );
}

/** All of the SQL is on the way to the button: a box that scrolls could hide some. */
function DatabaseChange({ proposal }: { proposal: DatabaseProposal }) {
  const sql = visible(proposal.sql);
  const lines = sql.split("\n").length;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">This changes the live database</h3>
      <ul className="text-xs text-muted-foreground">
        {proposal.changes.map((change) => (
          <li key={change} className="wrap-anywhere">
            {visible(change)}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">SQL, {lines} lines</p>
      <pre className="rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap wrap-anywhere">
        {sql}
      </pre>
      {proposal.warnings.map((warning) => (
        <p key={warning} className="text-sm wrap-anywhere text-destructive">
          {visible(warning)}
        </p>
      ))}
      {proposal.error !== null && (
        <Failure>{`A trial run failed: ${proposal.error}`}</Failure>
      )}
    </section>
  );
}

/** The change to approve, once the server has tried it; `null` when there is none. */
function useReview(app: App, version: Version | undefined, isIdle: boolean) {
  const [proposal, setProposal] = useState<DatabaseProposal | null>(null);
  const [isKnown, setIsKnown] = useState(false);
  const { error, run } = useWork();
  const number = version?.number;
  const hasMigrations = (version?.migrations.length ?? 0) > 0;

  const load = useCallback(async () => {
    setIsKnown(false);
    await run(async () => {
      const review = hasMigrations
        ? await api.reviewDatabase(app.id, number)
        : null;
      setProposal(review?.proposal ?? null);
      setIsKnown(true);
    });
  }, [app.id, number, hasMigrations, run]);

  useEffect(() => {
    if (isIdle && number !== undefined) void load();
  }, [isIdle, number, load]);
  return { proposal, isKnown, error };
}

export function PublishDialog({ app }: { app: App }) {
  const [version] = app.versions;
  const last = app.lastPublish;
  const isPublishing = last?.status === "running";
  const isLive = version?.number === app.publishedVersion;
  const review = useReview(app, version, !isPublishing && !app.isWorking);
  const [readProposal, setReadProposal] = useState<string | null>(null);
  const { isBusy, error, run } = useWork();

  const { proposal } = review;
  const isRead = readProposal === proposal?.id;
  const isBlocked = proposal !== null && !isRead;
  const canPublish =
    review.isKnown && proposal?.error == null && !isBlocked && !app.isWorking;

  const publish = () =>
    run(() =>
      api.publish(app.id, {
        version: version?.number,
        approval: proposal
          ? { proposal: proposal.id, checksum: proposal.checksum }
          : undefined,
      }),
    );

  return (
    <Dialog open onOpenChange={() => close(PARAM.publish)}>
      <DialogContent className="flex max-h-[85%] flex-col overflow-auto border sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Publish</DialogTitle>
        </DialogHeader>
        {app.url !== null && (
          <a
            href={app.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm font-medium wrap-anywhere hover:underline"
          >
            {app.url}
            <ExternalLinkIcon className="size-4 shrink-0" aria-hidden="true" />
          </a>
        )}
        {version === undefined && (
          <p className="py-6 text-center text-muted-foreground">
            There is nothing to publish yet
          </p>
        )}
        {isPublishing && (
          <p role="status" className="flex items-center gap-2">
            <Spinner aria-hidden="true" /> Publishing version {last.version}
          </p>
        )}
        {!isPublishing && last?.failure && (
          <section className="flex min-h-0 flex-col gap-2">
            <Failure>{PUBLISH_FAILURE_TEXT[last.failure]}</Failure>
            {last.log !== "" && (
              <Listing label="Build output">{last.log}</Listing>
            )}
          </section>
        )}
        {version !== undefined && !isPublishing && !isLive && (
          <>
            {!version.passed && (
              <Failure>The last check of this version found problems.</Failure>
            )}
            {proposal && <DatabaseChange proposal={proposal} />}
            {proposal && (
              <Label className="flex items-center gap-2">
                <Checkbox
                  checked={isRead}
                  onCheckedChange={(checked) =>
                    setReadProposal(checked ? proposal.id : null)
                  }
                />
                I have read this and want it to run
              </Label>
            )}
          </>
        )}
        <Failure>{error ?? review.error}</Failure>
        {version !== undefined && (
          <div className="flex justify-end gap-2">
            {app.url !== null && (
              <Button
                variant="secondary"
                disabled={isBusy || isPublishing}
                onClick={() => run(() => api.unpublish(app.id))}
              >
                Take offline
              </Button>
            )}
            {!isLive && (
              <Button
                disabled={isBusy || isPublishing || !canPublish}
                onClick={publish}
              >
                {(isBusy || isPublishing) && <Spinner />}
                {proposal ? "Change database and publish" : "Publish"} version{" "}
                {version.number}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
