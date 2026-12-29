import { useEffect } from "react";
import { applyLanguage, useText } from "~/i18n";
import { applyTheme, takeShared, useApp } from "~/platform/app";
import { addBadge, useLibrary } from "~/storage/library";
import { useSettings } from "~/storage/settings";
import { ClipartsPage } from "./cliparts/cliparts-page";
import { DesignPage } from "./design/design-page";
import { DesignsPage } from "./designs/designs-page";
import { DevicePage } from "./device/device-page";
import { ClipartStudio, MessageStudio } from "./draw/draw-pages";
import { Toasts, tell } from "./parts/toast";
import { go, useRoute } from "./route";
import { SettingsPage } from "./settings/settings-page";
import { LinkDialog } from "./share/link-dialog";
import { Receiver, receiveClip, receiveFiles } from "./share/receive";
import { Shell } from "./shell";

export function App() {
  const t = useText();
  const route = useRoute();
  const { theme, language } = useSettings();
  const update = useApp((app) => app.update);
  const status = useLibrary((library) => library.status);

  useEffect(() => applyTheme(theme), [theme]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new choice has to be applied
  useEffect(() => void applyLanguage(), [language]);

  useEffect(() => {
    if (update) tell(t.app.update, { label: t.app.restart, run: update }, true);
  }, [update, t]);

  useEffect(() => {
    if (status === "loading") return;
    if (route.page === "new") go({ page: "design", id: addBadge().id }, { replace: true });
    if (route.page === "shared") {
      go({ page: "designs" }, { replace: true });
      void takeShared().then(({ files, text }) => {
        if (files.length) void receiveFiles(files);
        else if (text) receiveClip({ kind: "text", text });
      });
    }
  }, [route.page, status]);

  let page = <DesignsPage />;
  if (route.page === "settings") page = <SettingsPage />;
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
