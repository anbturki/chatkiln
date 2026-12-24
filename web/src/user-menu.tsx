import { SettingsIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api.ts";
import { THEME_NAMES, THEMES, useTheme } from "@/lib/theme.ts";

export function UserMenu() {
  const { theme, change } = useTheme();
  const signOut = () => api.signOut().finally(() => window.location.reload());

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" aria-label="Settings" />}
      >
        <SettingsIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto border">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Colours</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={theme} onValueChange={change}>
            {THEMES.map((name) => (
              <DropdownMenuRadioItem key={name} value={name}>
                {THEME_NAMES[name]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut}>Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
