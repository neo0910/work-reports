import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import styles from "./styles.module.css";

export type TabsItem = {
  value: string;
  label: string;
  count?: number;
  content: ReactNode;
};

export type TabsProps = {
  items: TabsItem[];
  defaultValue?: string;
  className?: string;
};

export function Tabs({ items, defaultValue = items[0]?.value, className }: TabsProps) {
  return (
    <BaseTabs.Root className={cn(styles.root, className)} defaultValue={defaultValue}>
      <BaseTabs.List className={styles.list}>
        {items.map((item) => (
          <BaseTabs.Tab key={item.value} value={item.value} className={styles.tab}>
            {item.label}
            {item.count !== undefined && <span className={styles.count}>{item.count}</span>}
          </BaseTabs.Tab>
        ))}
      </BaseTabs.List>
      {items.map((item) => (
        <BaseTabs.Panel key={item.value} value={item.value} className={styles.panel}>
          {item.content}
        </BaseTabs.Panel>
      ))}
    </BaseTabs.Root>
  );
}
