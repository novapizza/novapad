// NovaPad: copied from NovaGitX on 2026-12-05.
import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";

import { cn } from "../../lib/utils";

/* Nova › Dialogs (restyled 2026-12-05; Radix stays for focus and Esc):
   a scrim that only dims, the box on elevated with a line edge, rounded-lg,
   no shadow, p-3, gap-3 between title block, content and buttons, at least
   16px from the window's sides. No X: Esc does what Cancel does, and a
   dialog without Cancel has its own Done button. No animation. */

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogPortal = DialogPrimitive.Portal;
const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay ref={ref} className={cn("fixed inset-0 z-[60] bg-scrim", className)} {...props} />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, onOpenAutoFocus, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      // Radix warns without a description; most dialogs have none.
      aria-describedby={undefined}
      // Focus the first text field; with none, the box itself, so a dialog
      // opened with the mouse shows no focus ring on its first button (Nova ›
      // Keyboard and focus). Tab still walks the buttons.
      onOpenAutoFocus={(e) => {
        onOpenAutoFocus?.(e)
        if (e.defaultPrevented) return
        const box = e.currentTarget as HTMLElement
        const field = box.querySelector<HTMLElement>('input:not([type=checkbox]):not([type=radio]):not([disabled]), textarea:not([disabled])')
        e.preventDefault()
        ;(field ?? box).focus()
      }}
      tabIndex={-1}
      className={cn(
        "fixed left-1/2 top-1/2 z-[60] -translate-x-1/2 -translate-y-1/2 flex flex-col gap-3 w-full max-w-[min(32rem,calc(100vw-32px))] max-h-[calc(100vh-32px)] p-3 rounded-lg bg-elevated border border-line text-fg outline-none",
        className,
      )}
      {...props}
    >
      {children}
    </DialogPrimitive.Content>
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

/** The title block: title, then the body text, 8px apart. */
const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex flex-col gap-2", className)} {...props} />
);
DialogHeader.displayName = "DialogHeader";

/** Buttons at the bottom right, 12px apart, the main action last. */
const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex items-center justify-end gap-3", className)} {...props} />
);
DialogFooter.displayName = "DialogFooter";

/** Section rank: 14px semibold fg. */
const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn("text-sm font-semibold text-fg", className)} {...props} />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

/** Body rank: 12px regular fg-secondary. */
const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-xs text-fg-secondary", className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
