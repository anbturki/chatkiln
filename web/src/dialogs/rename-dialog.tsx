import type { App } from "chatkiln";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { close, PARAM } from "@/lib/address.ts";
import { api } from "@/lib/api.ts";
import { useWork } from "@/lib/use-work.ts";
import { Failure } from "@/notices.tsx";

const MAX_LENGTH = 60;

export function RenameDialog({ app }: { app: App }) {
  const [name, setName] = useState(app.name);
  const { isBusy, error, run } = useWork();
  const done = () => close(PARAM.rename);

  return (
    <Dialog open onOpenChange={done}>
      <DialogContent className="border">
        <DialogHeader>
          <DialogTitle>Rename the app</DialogTitle>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => api.renameApp(app.id, name).then(done));
          }}
        >
          <Input
            aria-label="Name"
            placeholder="Bike repair bookings"
            dir="auto"
            maxLength={MAX_LENGTH}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Button type="submit" disabled={isBusy || name.trim() === ""}>
            {isBusy && <Spinner />} Save
          </Button>
        </form>
        <Failure>{error}</Failure>
      </DialogContent>
    </Dialog>
  );
}
