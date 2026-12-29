import { useEffect } from "react";
import { applyLanguage, useText } from "~/i18n";
import { useSettings } from "~/storage/settings";
import { DesignPage } from "./design/design-page";
import { DesignsPage } from "./designs/designs-page";
import { Toasts } from "./parts/toast";
import { useRoute } from "./route";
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

  return (
    <>
      <Shell route={route}>{page}</Shell>
      <Toasts />
    </>
  );
}
