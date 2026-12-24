import "@fontsource-variable/geist";
import "./index.css";
import type { ServerInfo } from "chatkiln";
import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@/components/ui/button";
import { useAddress } from "@/lib/address.ts";
import { api, isSignedOut, messageOf } from "@/lib/api.ts";
import { Failure, Middle, Waiting } from "./notices.tsx";
import { AppScreen } from "./screens/app-screen.tsx";
import { Home } from "./screens/home.tsx";
import { SignIn } from "./screens/sign-in.tsx";

function Root() {
  const { app } = useAddress();
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    setError(null);
    api.info().then(setInfo, setError);
  }, []);
  useEffect(load, [load]);

  if (isSignedOut(error)) return <SignIn onDone={load} />;
  if (error !== null) {
    return (
      <Middle>
        <Failure>{messageOf(error)}</Failure>
        <Button variant="secondary" onClick={load}>
          Try again
        </Button>
      </Middle>
    );
  }
  if (info === null) return <Waiting>Opening</Waiting>;
  return app === null ? <Home info={info} /> : <AppScreen key={app} id={app} />;
}

const root = document.getElementById("root");
if (root !== null) {
  createRoot(root).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
}
