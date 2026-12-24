import type { App, Version } from "chatkiln";
import { DownloadIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { close, PARAM } from "@/lib/address.ts";
import { api, sourcePath } from "@/lib/api.ts";
import { useWork } from "@/lib/use-work.ts";
import { timeText } from "@/lib/words.ts";
import { Failure } from "@/notices.tsx";

function notesOf(version: Version, { publishedVersion }: App): string {
  const notes = [
    timeText(version.createdAt),
    version.restoredFrom !== null && `Put back from ${version.restoredFrom}`,
    version.number === publishedVersion && "Published",
    !version.passed && "Has problems",
  ];
  return notes.filter((note) => note !== false).join(", ");
}

export function VersionsDialog({ app }: { app: App }) {
  const { isBusy, error, run } = useWork();
  const newest = app.versions[0]?.number;

  return (
    <Dialog open onOpenChange={() => close(PARAM.versions)}>
      <DialogContent className="flex max-h-[80%] flex-col border sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Versions</DialogTitle>
        </DialogHeader>
        <Failure>{error}</Failure>
        {app.versions.length === 0 && (
          <p className="py-6 text-center text-muted-foreground">
            No version yet
          </p>
        )}
        <ul className="-mx-1 min-h-0 flex-1 overflow-auto px-1">
          {app.versions.map((version) => (
            <li
              key={version.number}
              className="flex items-center justify-between gap-2 py-1.5"
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium">
                  Version {version.number}
                </span>
                <span className="text-xs text-muted-foreground">
                  {notesOf(version, app)}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <a
                  href={sourcePath(app.id, version.number)}
                  download
                  aria-label={`Download version ${version.number}`}
                  className={buttonVariants({
                    variant: "ghost",
                    size: "icon-sm",
                  })}
                >
                  <DownloadIcon />
                </a>
                {version.number !== newest && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isBusy || app.isWorking}
                    onClick={() =>
                      run(() =>
                        api
                          .restore(app.id, version.number)
                          .then(() => close(PARAM.versions)),
                      )
                    }
                  >
                    Put back
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
