import type { AppSummary, ServerInfo } from "chatkiln";
import { useEffect, useState } from "react";
import { Mark } from "@/brand.tsx";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { appPath, go } from "@/lib/address.ts";
import { api } from "@/lib/api.ts";
import { useWork } from "@/lib/use-work.ts";
import { timeText } from "@/lib/words.ts";
import { Failure } from "@/notices.tsx";
import { RequestForm } from "@/request-form.tsx";
import { UserMenu } from "@/user-menu.tsx";

function useApps() {
  const [apps, setApps] = useState<readonly AppSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const { isBusy, error, run } = useWork();

  const load = (after?: string) =>
    run(async () => {
      const page = await api.listApps({ cursor: after });
      setApps((before) =>
        after === undefined ? page.data : [...before, ...page.data],
      );
      setCursor(page.nextCursor);
    });

  useEffect(() => void load(), []);
  return { apps, cursor, isBusy, error, load };
}

function AppRow({ app }: { app: AppSummary }) {
  const path = appPath(app.id);
  return (
    <li>
      <a
        href={path}
        className="flex items-center justify-between gap-4 rounded-md px-3 py-2 hover:bg-card focus-visible:bg-card"
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey) return;
          event.preventDefault();
          go(path);
        }}
      >
        <span className="truncate text-sm font-medium" dir="auto">
          {app.name}
        </span>
        <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
          {app.isWorking && <Spinner aria-label="Working" />}
          {app.url !== null && <span>Published</span>}
          <time dateTime={app.updatedAt}>{timeText(app.updatedAt)}</time>
        </span>
      </a>
    </li>
  );
}

export function Home({ info }: { info: ServerInfo }) {
  const { apps, cursor, isBusy, error, load } = useApps();

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between px-3 py-2">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Mark className="size-5" /> chatkiln
        </span>
        <UserMenu />
      </header>
      <main className="flex min-h-0 flex-1 flex-col overflow-auto">
        <div className="m-auto flex w-full max-w-xl flex-col gap-8 p-6">
          <section className="flex flex-col gap-4">
            <h1 className="text-center text-2xl font-semibold tracking-tight">
              What do you want to make?
            </h1>
            <RequestForm
              label="What to make"
              placeholder="A booking page for my bike repair shop"
              button="Make it"
              onSend={async (request) => {
                const { id } = await api.createApp(request);
                go(appPath(id));
              }}
            />
            {info.isScripted && (
              <p className="text-center text-xs text-muted-foreground">
                No model is set up. A fixed script answers instead.
              </p>
            )}
          </section>
          <Failure>{error}</Failure>
          {apps.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="px-3 text-xs font-medium text-muted-foreground">
                Your apps
              </h2>
              <ul className="flex flex-col">
                {apps.map((app) => (
                  <AppRow key={app.id} app={app} />
                ))}
              </ul>
              {cursor !== null && (
                <Button
                  variant="ghost"
                  disabled={isBusy}
                  onClick={() => load(cursor)}
                >
                  More
                </Button>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
