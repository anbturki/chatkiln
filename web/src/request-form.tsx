import { ArrowUpIcon, SquareIcon } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useWork } from "@/lib/use-work.ts";
import { Failure } from "./notices.tsx";

interface RequestFormProps {
  readonly label: string;
  readonly placeholder: string;
  readonly button: string;
  readonly onSend: (request: string) => Promise<unknown>;
  /** Shown in place of the button while the app is being changed. */
  readonly onStop?: () => Promise<unknown>;
}

export function RequestForm(props: RequestFormProps) {
  const { label, placeholder, button, onSend, onStop } = props;
  const [request, setRequest] = useState("");
  const { isBusy, error, run } = useWork();
  const field = useId();
  const isEmpty = request.trim() === "";

  function send() {
    if (isEmpty || isBusy || onStop) return;
    void run(async () => {
      await onSend(request);
      setRequest("");
    });
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const isSend =
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing;
    if (!isSend) return;
    event.preventDefault();
    send();
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <label htmlFor={field} className="sr-only">
        {label}
      </label>
      <Textarea
        id={field}
        autoFocus
        dir="auto"
        className="max-h-60 resize-none bg-card"
        placeholder={placeholder}
        value={request}
        onChange={(event) => setRequest(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="flex items-center justify-between gap-2">
        <Failure>{error}</Failure>
        {onStop ? (
          <Button
            type="button"
            variant="secondary"
            className="ml-auto"
            disabled={isBusy}
            onClick={() => run(onStop)}
          >
            <SquareIcon /> Stop
          </Button>
        ) : (
          <Button
            type="submit"
            className="ml-auto"
            disabled={isEmpty || isBusy}
          >
            {isBusy ? <Spinner /> : <ArrowUpIcon />} {button}
          </Button>
        )}
      </div>
    </form>
  );
}
