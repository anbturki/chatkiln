import type { Preview as PreviewPlace } from "chatkiln";
import {
  ExternalLinkIcon,
  MonitorIcon,
  RotateCwIcon,
  SmartphoneIcon,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api, messageOf } from "@/lib/api.ts";
import { Failure, Middle, Waiting } from "@/notices.tsx";

const KEEP_ALIVE_MS = 60_000;

const SIZES = ["desktop", "phone"] as const;
/** The toolbar has the tone a pressed button would have elsewhere. */
const PRESSED = "aria-pressed:bg-card";
type Size = (typeof SIZES)[number];
const SIZE_CLASS: Record<Size, string> = {
  desktop: "w-full",
  phone: "mx-auto aspect-9/19 max-w-full",
};

/** Asks for the preview, and asks again so that it is not put away while it is looked at. */
function usePreview(id: string) {
  const [place, setPlace] = useState<PreviewPlace | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api.preview(id);
      setError(null);
      // Each answer has a new token; only another address needs another frame.
      setPlace((now) => (now?.address === next.address ? now : next));
    } catch (failure) {
      setPlace(null);
      setError(messageOf(failure));
    }
  }, [id]);

  useEffect(() => {
    void load();
    const again = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = setInterval(again, KEEP_ALIVE_MS);
    document.addEventListener("visibilitychange", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, [load]);

  const retry = () => {
    setError(null);
    void load();
  };
  return { place, error, load, retry };
}

/** A new tab gets a fresh link: the frame's own may have run out. */
async function openInTab(id: string) {
  const tab = window.open("about:blank");
  const { url } = await api.preview(id);
  if (tab === null) return;
  tab.opener = null;
  tab.location.href = url;
}

interface PreviewProps {
  readonly id: string;
  readonly name: string;
  /** The newest version; another one shows the page anew. */
  readonly version: number;
}

export function Preview({ id, name, version }: PreviewProps) {
  const { place, error, load, retry } = usePreview(id);
  const [size, setSize] = useState<Size>("desktop");
  const [reloads, setReloads] = useState(0);

  useEffect(() => void load(), [version, load]);

  return (
    <section
      aria-label="Preview"
      className="flex h-full flex-col gap-2 bg-muted p-2"
    >
      <div className="flex items-center gap-1">
        <ToggleGroup
          size="sm"
          spacing={0}
          aria-label="Size"
          value={[size]}
          onValueChange={([next]) => setSize((next as Size) ?? size)}
        >
          <ToggleGroupItem
            value="desktop"
            aria-label="Full width"
            className={PRESSED}
          >
            <MonitorIcon />
          </ToggleGroupItem>
          <ToggleGroupItem value="phone" aria-label="Phone" className={PRESSED}>
            <SmartphoneIcon />
          </ToggleGroupItem>
        </ToggleGroup>
        <Button
          variant="ghost"
          size="icon-sm"
          className="ml-auto"
          aria-label="Reload the preview"
          onClick={() => setReloads(reloads + 1)}
        >
          <RotateCwIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Open the preview in a new tab"
          disabled={place === null}
          onClick={() => openInTab(id)}
        >
          <ExternalLinkIcon />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1">
        {error !== null && (
          <Middle>
            <Failure>{error}</Failure>
            <Button variant="secondary" onClick={retry}>
              Try again
            </Button>
          </Middle>
        )}
        {error === null && place === null && (
          <Waiting>Starting the preview</Waiting>
        )}
        {place !== null && (
          <iframe
            key={`${place.address} ${reloads}`}
            title={`Preview of ${name}`}
            src={place.url}
            // Without a way to move this page, or to open one that is not held the same way.
            sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-downloads"
            referrerPolicy="no-referrer"
            className={`h-full rounded-md bg-white ${SIZE_CLASS[size]}`}
          />
        )}
      </div>
    </section>
  );
}
