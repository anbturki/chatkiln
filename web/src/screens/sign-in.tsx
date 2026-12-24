import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useState } from "react";
import { Mark } from "@/brand.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api.ts";
import { useWork } from "@/lib/use-work.ts";
import { Failure } from "@/notices.tsx";

export function SignIn({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [isShown, setIsShown] = useState(false);
  const { isBusy, error, run } = useWork();

  return (
    <main className="flex h-full items-center justify-center p-6">
      <form
        className="flex w-full max-w-xs flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await api.signIn(password);
            onDone();
          });
        }}
      >
        <div className="flex items-center gap-2">
          <Mark className="size-6" />
          <h1 className="text-lg font-semibold">Sign in to chatkiln</h1>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">Password</Label>
          <div className="flex gap-2">
            <Input
              id="password"
              type={isShown ? "text" : "password"}
              autoComplete="current-password"
              placeholder="BUILDER_PASSWORD in .env"
              autoFocus
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={isShown ? "Hide password" : "Show password"}
              onClick={() => setIsShown(!isShown)}
            >
              {isShown ? <EyeOffIcon /> : <EyeIcon />}
            </Button>
          </div>
        </div>
        <Failure>{error}</Failure>
        <Button type="submit" disabled={isBusy}>
          {isBusy && <Spinner />} Sign in
        </Button>
      </form>
    </main>
  );
}
