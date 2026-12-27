import React from "react";
import { Tab, Tabs } from "nextra/components";
import {
  PACKAGE_MANAGERS,
  PACKAGE_MANAGER_STORAGE_KEY,
  convertNpmCommands,
} from "../../package-managers/convert-npm-commands";
import { InstallCommand } from "./install-command";
import styles from "./landing-page.module.css";

/** Shows an npm command for each package manager, and shares the choice with the docs. */
export function InstallCommandTabs({ npmCommand }: { npmCommand: string }) {
  return (
    <div className={styles.installTabs}>
      <Tabs items={PACKAGE_MANAGERS} storageKey={PACKAGE_MANAGER_STORAGE_KEY}>
        {PACKAGE_MANAGERS.map((packageManager) => (
          <Tab key={packageManager}>
            <InstallCommand
              command={convertNpmCommands(npmCommand, packageManager)}
            />
          </Tab>
        ))}
      </Tabs>
    </div>
  );
}
