'use client';
import { createAlertDialog } from '@gluestack-ui/core/alert-dialog/creator';
import { tva, withStyleContext } from '@gluestack-ui/utils/nativewind-utils';
import { styled } from 'nativewind';
import React from 'react';
import { Pressable, ScrollView, View, type PressableProps, type ViewProps } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';

const SCOPE = 'ALERT_DIALOG';

// NativeWind v5: Reanimated components need `styled` to take a className.
const AnimatedView = styled(Animated.createAnimatedComponent(View) as unknown as React.ComponentType<ViewProps>, { className: 'style' });
const AnimatedPressable = styled(Animated.createAnimatedComponent(Pressable) as unknown as React.ComponentType<PressableProps>, { className: 'style' });

const UIAlertDialog = createAlertDialog({
  Root: withStyleContext(View, SCOPE),
  Body: ScrollView,
  Content: AnimatedView,
  CloseButton: Pressable,
  Header: View,
  Footer: View,
  Backdrop: AnimatedPressable,
});

const rootStyle = tva({ base: 'h-full w-full items-center justify-center px-6 web:pointer-events-none' });
const contentStyle = tva({ base: 'w-full max-w-[420px] gap-3 overflow-hidden rounded-card-lg border border-line bg-white p-6 shadow-soft' });
const headerStyle = tva({ base: 'flex-row items-center gap-3' });
const footerStyle = tva({ base: 'mt-2 flex-row items-center gap-3' });
const backdropStyle = tva({ base: 'absolute bottom-0 left-0 right-0 top-0 bg-ink/50 web:cursor-default' });

type RootProps = React.ComponentPropsWithoutRef<typeof UIAlertDialog>;
const AlertDialog = React.forwardRef<React.ComponentRef<typeof UIAlertDialog>, RootProps>(function AlertDialog({ className, ...props }, ref) {
  return <UIAlertDialog ref={ref} {...props} className={rootStyle({ class: className })} pointerEvents="box-none" />;
});

type ContentProps = React.ComponentPropsWithoutRef<typeof UIAlertDialog.Content> & { className?: string };
const AlertDialogContent = React.forwardRef<React.ComponentRef<typeof UIAlertDialog.Content>, ContentProps>(function AlertDialogContent(
  { className, ...props },
  ref,
) {
  return (
    <UIAlertDialog.Content
      pointerEvents="auto"
      // @ts-expect-error Reanimated props pass through the gluestack creator.
      entering={ZoomIn.duration(200).withInitialValues({ transform: [{ scale: 0.92 }], opacity: 0 })}
      exiting={FadeOut.duration(150)}
      ref={ref}
      {...props}
      className={contentStyle({ class: className })}
    />
  );
});

type ViewPart = React.ComponentPropsWithoutRef<typeof UIAlertDialog.Header>;
const AlertDialogHeader = React.forwardRef<React.ComponentRef<typeof UIAlertDialog.Header>, ViewPart>(function AlertDialogHeader({ className, ...props }, ref) {
  return <UIAlertDialog.Header ref={ref} {...props} className={headerStyle({ class: className })} />;
});
const AlertDialogFooter = React.forwardRef<React.ComponentRef<typeof UIAlertDialog.Footer>, ViewPart>(function AlertDialogFooter({ className, ...props }, ref) {
  return <UIAlertDialog.Footer ref={ref} {...props} className={footerStyle({ class: className })} />;
});
const AlertDialogBody = UIAlertDialog.Body;

type BackdropProps = React.ComponentPropsWithoutRef<typeof UIAlertDialog.Backdrop> & { className?: string };
const AlertDialogBackdrop = React.forwardRef<React.ComponentRef<typeof UIAlertDialog.Backdrop>, BackdropProps>(function AlertDialogBackdrop(
  { className, ...props },
  ref,
) {
  return (
    <UIAlertDialog.Backdrop
      ref={ref}
      {...props}
      // @ts-expect-error Reanimated props pass through the gluestack creator.
      entering={FadeIn.duration(200).easing(Easing.linear)}
      exiting={FadeOut.duration(200).easing(Easing.linear)}
      className={backdropStyle({ class: className })}
    />
  );
});

AlertDialog.displayName = 'AlertDialog';
AlertDialogContent.displayName = 'AlertDialogContent';
AlertDialogHeader.displayName = 'AlertDialogHeader';
AlertDialogFooter.displayName = 'AlertDialogFooter';
AlertDialogBackdrop.displayName = 'AlertDialogBackdrop';

export { AlertDialog, AlertDialogBackdrop, AlertDialogBody, AlertDialogContent, AlertDialogFooter, AlertDialogHeader };
