import type { App } from "chatkiln";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { close, go, HOME_PATH, PARAM } from "@/lib/address.ts";
import { api } from "@/lib/api.ts";
import { useWork } from "@/lib/use-work.ts";
import { Failure } from "@/notices.tsx";

function whatGoes({ url, database }: App): string {
  const online = url === null ? "" : " It also goes offline.";
  const rows =
    database === null ? "" : ` Its rows stay in the database ${database}.`;
  return `Its versions and chat are deleted for good.${online}${rows}`;
}

export function RemoveDialog({ app }: { app: App }) {
  const { isBusy, error, run } = useWork();

  return (
    <AlertDialog open onOpenChange={() => close(PARAM.remove)}>
      <AlertDialogContent className="border">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {app.name}?</AlertDialogTitle>
          <AlertDialogDescription>{whatGoes(app)}</AlertDialogDescription>
        </AlertDialogHeader>
        <Failure>{error}</Failure>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={isBusy}
            onClick={() =>
              run(() => api.deleteApp(app.id).then(() => go(HOME_PATH)))
            }
          >
            {isBusy && <Spinner />} Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
