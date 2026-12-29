import { packLink } from "~/core/exchange";
import type { Badge } from "~/core/message";
import { titleOf } from "../preview";
import { pathOf } from "../route";

const home = () => location.href.replace(/#.*$/, "");

/** Opens the design in any browser. Everything is in the link itself, nothing gets uploaded. */
export async function linkTo(badge?: Pick<Badge, "name" | "messages">): Promise<string> {
  if (!badge) return home();
  const code = await packLink({ name: titleOf(badge), messages: badge.messages });
  return home() + pathOf({ page: "import", code });
}
