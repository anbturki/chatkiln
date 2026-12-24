import type { App } from "chatkiln";
import { ChevronDownIcon } from "lucide-react";
import { useEffect } from "react";
import { Mark } from "@/brand.tsx";
import { Chat } from "@/chat/chat.tsx";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PublishDialog } from "@/dialogs/publish-dialog.tsx";
import { RemoveDialog } from "@/dialogs/remove-dialog.tsx";
import { RenameDialog } from "@/dialogs/rename-dialog.tsx";
import { VersionsDialog } from "@/dialogs/versions-dialog.tsx";
import { go, HOME_PATH, open, PARAM, show, useAddress } from "@/lib/address.ts";
import { useApp } from "@/lib/use-app.ts";
import { Middle, Waiting } from "@/notices.tsx";
import { Preview } from "@/preview/preview.tsx";
import { UserMenu } from "@/user-menu.tsx";

const VIEWS = ["chat", "preview"] as const;
type View = (typeof VIEWS)[number];
const VIEW_NAMES: Record<View, string> = { chat: "Chat", preview: "Preview" };

const toHome = () => go(HOME_PATH);

function AppMenu({ app }: { app: App }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" className="min-w-0 shrink" />}
      >
        <span className="truncate" dir="auto">
          {app.name}
        </span>
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-auto border">
        <DropdownMenuItem onClick={() => open(PARAM.versions)}>
          Versions
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => open(PARAM.rename)}>
          Rename
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => open(PARAM.remove)}
        >
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One half at a time, for narrow screens only. */
function ViewSwitch({ view }: { view: View }) {
  return (
    <ToggleGroup
      size="sm"
      spacing={0}
      aria-label="View"
      className="md:hidden"
      value={[view]}
      onValueChange={([next]) => show(PARAM.view, next ?? view)}
    >
      {VIEWS.map((name) => (
        <ToggleGroupItem key={name} value={name}>
          {VIEW_NAMES[name]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function AppScreen({ id }: { id: string }) {
  const { app, turns, text, isGone } = useApp(id);
  const address = useAddress();
  const view: View =
    address.valueOf(PARAM.view) === "preview" ? "preview" : "chat";
  const name = app?.name;

  useEffect(() => {
    if (name !== undefined) document.title = `${name} - chatkiln`;
    return () => {
      document.title = "chatkiln";
    };
  }, [name]);

  if (isGone) {
    return (
      <Middle>
        <p>There is no such app.</p>
        <Button variant="secondary" onClick={toHome}>
          Your apps
        </Button>
      </Middle>
    );
  }
  if (app === null) return <Waiting>Opening the app</Waiting>;

  const newest = app.versions[0]?.number ?? 0;
  const isHidden = (half: View) => (view === half ? "" : "max-md:hidden");
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 px-3 py-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Your apps"
          onClick={toHome}
        >
          <Mark className="size-5" />
        </Button>
        <h1 className="sr-only">{app.name}</h1>
        <AppMenu app={app} />
        <div className="ml-auto flex items-center gap-2">
          <ViewSwitch view={view} />
          <Button disabled={newest === 0} onClick={() => open(PARAM.publish)}>
            Publish
          </Button>
          <UserMenu />
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <main className={`w-full md:w-2/5 md:max-w-lg ${isHidden("chat")}`}>
          <Chat id={id} turns={turns} text={text} />
        </main>
        <div className={`min-w-0 flex-1 ${isHidden("preview")}`}>
          <Preview id={id} name={app.name} version={newest} />
        </div>
      </div>
      {address.has(PARAM.publish) && <PublishDialog app={app} />}
      {address.has(PARAM.versions) && <VersionsDialog app={app} />}
      {address.has(PARAM.rename) && <RenameDialog app={app} />}
      {address.has(PARAM.remove) && <RemoveDialog app={app} />}
    </div>
  );
}
