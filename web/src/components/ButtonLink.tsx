import type { VariantProps } from "class-variance-authority";
import { Link, type LinkProps } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";

/** A link that looks like a button. */
export function ButtonLink({ variant, size, className, ...props }: LinkProps & VariantProps<typeof buttonVariants>) {
  return <Link className={buttonVariants({ variant, size, className })} {...props} />;
}
