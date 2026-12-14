"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"

/** shadcn/ui Sonner: short "Saved" style messages. Call `toast(...)` from "sonner" anywhere in the app. */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="top-center"
      closeButton
      toastOptions={{
        classNames: {
          toast: "!rounded-card !border !border-line !bg-white !font-sans !text-ink !shadow-soft",
          description: "!text-muted",
          success: "[&_[data-icon]]:!text-success",
          error: "[&_[data-icon]]:!text-danger",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
