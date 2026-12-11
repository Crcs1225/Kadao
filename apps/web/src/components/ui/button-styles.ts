import { buttonVariants } from "./button";

/** Class names of shadcn/ui buttons, for links and labels that look like buttons. Real buttons use <Button>. */
export const btn = {
  primary: buttonVariants(),
  outline: buttonVariants({ variant: "outline" }),
  danger: buttonVariants({ variant: "destructive" }),
  soft: buttonVariants({ variant: "soft" }),
};
