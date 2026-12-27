import { COMMAND } from "./product.ts";

export const SETUP_USAGE = `Usage: ${COMMAND} setup [FOLDER] [settings]

Writes a folder with all that chatkiln needs, and starts it with Docker. It asks
for what you leave out. With --yes it asks nothing and takes the defaults.

  --port PORT             of the page, on 127.0.0.1 (3450)
  --preview-port PORT     of the previews (the one after --port)
  --apps-port PORT        of the published apps (the one after that)
  --page-url URL          with your own domain, all three:
  --preview-url URL         the page, what previews are below,
  --apps-url URL            and what published apps are below
  --isolation KIND        gvisor or container (gvisor when your Docker has it)
  --provider NAME         scripted, anthropic, openai or openai-compatible (scripted)
  --model NAME            the provider's name for the model
  --model-url URL         for openai-compatible, such as https://models.example.com/v1
  --model-key-file FILE   holds the provider's key. - reads standard input.
                          Or set MODEL_PROVIDER_KEY in the environment
  --monthly-usd NUMBER    stops the model when this much was spent in a month
  --no-key-check          do not ask the provider whether it takes the key
  --settings FILE         a JSON file with any of these, such as {"port": 3450}
  --yes                   ask nothing
`;

/** Also what a settings file can hold. */
export const SETTINGS = [
  "port",
  "preview-port",
  "apps-port",
  "page-url",
  "preview-url",
  "apps-url",
  "isolation",
  "provider",
  "model",
  "model-url",
  "model-key-file",
  "monthly-usd",
] as const;
export type SettingName = (typeof SETTINGS)[number];

export const SWITCHES = ["no-key-check", "yes", "help"] as const;
export type SwitchName = (typeof SWITCHES)[number];
