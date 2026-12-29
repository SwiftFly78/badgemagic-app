import { useEffect } from "react";
import { applyLanguage, useText } from "~/i18n";
import { useSettings } from "~/storage/settings";
import { ClipartsPage } from "./cliparts/cliparts-page";
import { DesignPage } from "./design/design-page";
import { DesignsPage } from "./designs/designs-page";
import { DevicePage } from "./device/device-page";
import { ClipartStudio, MessageStudio } from "./draw/draw-pages";
import { Toasts } from "./parts/toast";
import { useRoute } from "./route";
import { LinkDialog } from "./share/link-dialog";
import { Receiver } from "./share/receive";
import { Page, Shell } from "./shell";

export function App() {
  const t = useText();
  const route = useRoute();
  const { theme, language } = useSettings();

  useEffect(() => {
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new choice has to be applied
  useEffect(() => void applyLanguage(), [language]);

  let page = <Page title={t.nav.settings}>{null}</Page>;
  if (route.page === "designs" || route.page === "unknown" || route.page === "import")
    page = <DesignsPage />;
  if (route.page === "design") page = <DesignPage id={route.id} />;
  if (route.page === "cliparts") page = <ClipartsPage />;
  if (route.page === "device") page = <DevicePage />;

  const studio =
    route.page === "draw" ? (
      <MessageStudio key={route.messageId} id={route.id} messageId={route.messageId} />
    ) : (
      route.page === "clipart" && <ClipartStudio key={route.id} id={route.id} />
    );

  return (
    <>
      {studio || (
        <Shell route={route}>
          {page}
          {route.page === "import" && <LinkDialog key={route.code} code={route.code} />}
          <Receiver />
        </Shell>
      )}
      <Toasts />
    </>
  );
}
