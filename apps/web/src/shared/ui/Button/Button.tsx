import { Button as BaseButton } from "@base-ui/react/button";
import { useButton } from "./logic/useButton";
import type { ButtonProps } from "./types";

export function Button(props: ButtonProps) {
  const { buttonClasses, buttonProps } = useButton(props);
  return <BaseButton className={buttonClasses} {...buttonProps} />;
}
