// NovaPad: copied from NovaGitX's components/ui/dropdown-menu.tsx on 2026-12-05.
import * as React from "react";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { Check, ChevronRight } from "lucide-react";
import { Icon } from "../nova/Icon";
import { cn } from "../../lib/utils";
import {
  ARROW_H, ARROW_W, CalloutTriangle, MENU_BOX, MENU_LABEL, MENU_SEPARATOR, MENU_SHORTCUT, RowIcon, rowClass,
  type MenuItemLookProps,
} from "./menu-look";

/* A menu that opens from a control: Nova's callout (12px gap, triangle,
   centred on the control, kept 8px inside the window, flipped when there's
   no room). Restyled 2026-12-05. */

const DropdownMenu = DropdownMenuPrimitive.Root;
const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
const DropdownMenuGroup = DropdownMenuPrimitive.Group;
const DropdownMenuPortal = DropdownMenuPrimitive.Portal;
const DropdownMenuSub = DropdownMenuPrimitive.Sub;
const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup;

const DropdownMenuSubTrigger = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.SubTrigger>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubTrigger> & MenuItemLookProps
>(({ className, icon, children, ...props }, ref) => (
  <DropdownMenuPrimitive.SubTrigger ref={ref} className={rowClass(cn("data-[state=open]:bg-elevated-hover data-[state=open]:text-fg", className))} {...props}>
    <RowIcon icon={icon} />
    {children}
    <Icon icon={ChevronRight} size={16} className="ml-auto" />
  </DropdownMenuPrimitive.SubTrigger>
));
DropdownMenuSubTrigger.displayName = DropdownMenuPrimitive.SubTrigger.displayName;

const DropdownMenuSubContent = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.SubContent>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubContent>
>(({ className, sideOffset = 4, ...props }, ref) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.SubContent ref={ref} sideOffset={sideOffset} collisionPadding={8} className={cn(MENU_BOX, className)} {...props} />
  </DropdownMenuPrimitive.Portal>
));
DropdownMenuSubContent.displayName = DropdownMenuPrimitive.SubContent.displayName;

const DropdownMenuContent = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>
>(({ className, children, align = "center", ...props }, ref) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.Content
      ref={ref}
      // Radix adds the arrow's drawn height (CalloutTriangle's svg is
      // ARROW_H + 1 tall) to sideOffset: 3 + 9 = Nova's 12px gap, measured
      // in the running app (NovaPad, 2026-12-05; 12 - ARROW_H gave 13px).
      sideOffset={12 - (ARROW_H + 1)}
      align={align}
      collisionPadding={8}
      arrowPadding={8}
      className={cn(MENU_BOX, "max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto", className)}
      {...props}
    >
      {children}
      <DropdownMenuPrimitive.Arrow asChild width={ARROW_W} height={ARROW_H}>
        <CalloutTriangle />
      </DropdownMenuPrimitive.Arrow>
    </DropdownMenuPrimitive.Content>
  </DropdownMenuPrimitive.Portal>
));
DropdownMenuContent.displayName = DropdownMenuPrimitive.Content.displayName;

const DropdownMenuItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & MenuItemLookProps
>(({ className, icon, danger, children, ...props }, ref) => (
  <DropdownMenuPrimitive.Item ref={ref} className={rowClass(className, danger)} {...props}>
    <RowIcon icon={icon} />
    {children}
  </DropdownMenuPrimitive.Item>
));
DropdownMenuItem.displayName = DropdownMenuPrimitive.Item.displayName;

const DropdownMenuCheckboxItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.CheckboxItem>
>(({ className, children, checked, ...props }, ref) => (
  <DropdownMenuPrimitive.CheckboxItem ref={ref} className={rowClass(className)} checked={checked} {...props}>
    {children}
    <DropdownMenuPrimitive.ItemIndicator className="ml-auto">
      <Icon icon={Check} size={16} />
    </DropdownMenuPrimitive.ItemIndicator>
  </DropdownMenuPrimitive.CheckboxItem>
));
DropdownMenuCheckboxItem.displayName = DropdownMenuPrimitive.CheckboxItem.displayName;

const DropdownMenuRadioItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.RadioItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.RadioItem>
>(({ className, children, ...props }, ref) => (
  <DropdownMenuPrimitive.RadioItem ref={ref} className={rowClass(className)} {...props}>
    {children}
    <DropdownMenuPrimitive.ItemIndicator className="ml-auto">
      <Icon icon={Check} size={16} />
    </DropdownMenuPrimitive.ItemIndicator>
  </DropdownMenuPrimitive.RadioItem>
));
DropdownMenuRadioItem.displayName = DropdownMenuPrimitive.RadioItem.displayName;

const DropdownMenuLabel = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Label>
>(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.Label ref={ref} className={cn(MENU_LABEL, className)} {...props} />
));
DropdownMenuLabel.displayName = DropdownMenuPrimitive.Label.displayName;

const DropdownMenuSeparator = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.Separator ref={ref} className={cn(MENU_SEPARATOR, className)} {...props} />
));
DropdownMenuSeparator.displayName = DropdownMenuPrimitive.Separator.displayName;

const DropdownMenuShortcut = ({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) => (
  <span className={cn(MENU_SHORTCUT, className)} {...props} />
);
DropdownMenuShortcut.displayName = "DropdownMenuShortcut";

export {
  DropdownMenuShortcut,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
};
