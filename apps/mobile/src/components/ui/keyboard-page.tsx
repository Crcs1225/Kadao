import { createContext, type ComponentRef, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Dimensions, Keyboard, Platform, TextInput, View, type KeyboardEvent, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { keyboardSpace } from '@/lib/keyboard-space';
import { hasPhoneButtons } from '@/lib/nav-space';

import { Box } from './gluestack';

export type ScrollRef = ComponentRef<typeof ScrollView>;

const KeyboardOpen = createContext(false);

/** Clear space between a footer's button and the phone's own Back, Home and Recents buttons. */
const ABOVE_BUTTONS = 12;

/** The row pinned under a page: clear of the phone's own buttons, and close to the keyboard while typing. */
export function PageFooter({ children, className = 'border-t border-line bg-white px-6 pt-4', min = 16 }: { children: ReactNode; className?: string; min?: number }) {
  const { bottom } = useSafeAreaInsets();
  const typing = useContext(KeyboardOpen);
  return <Box className={className} style={{ paddingBottom: typing ? 12 : hasPhoneButtons(bottom) ? bottom + ABOVE_BUTTONS : Math.max(bottom, min) }}>{children}</Box>;
}

/** A field scrolled this far above the keyboard, so its label's next line or error still shows. */
const FIELD_GAP = 24;

/**
 * The outer box of a page. While the keyboard is open it keeps the page above it (Android draws the app behind the
 * keyboard), and scrolls the field being typed in into view. `scroll`: the page's main scroll view.
 */
export function KeyboardPage({ scroll, className, style, children }: {
  scroll?: RefObject<ScrollRef | null>;
  className?: string;
  style?: { paddingTop?: number; marginTop?: number };
  children: ReactNode;
}) {
  const page = useRef<ComponentRef<typeof View>>(null);
  const event = useRef<KeyboardEvent | null>(null);
  const [space, setSpace] = useState(0);
  const { bottom: navBar } = useSafeAreaInsets();

  const measure = useCallback(() => {
    const open = event.current;
    if (!open) return setSpace(0);
    page.current?.measureInWindow((_x, y, _w, height) => {
      if (event.current !== open) return;
      setSpace(keyboardSpace({
        pageBottom: y + height, keyboardTop: open.endCoordinates.screenY, keyboardHeight: open.endCoordinates.height,
        screenHeight: Dimensions.get('screen').height, navBar, android: Platform.OS === 'android',
      }));
    });
  }, [navBar]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      event.current = e;
      measure();
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      event.current = null;
      setSpace(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [measure]);

  // The page is shorter now: bring the field back into view when the keyboard would have covered it.
  useEffect(() => {
    if (!space || !scroll) return;
    const id = setTimeout(() => revealField(scroll.current), 80);
    return () => clearTimeout(id);
  }, [space, scroll]);

  return (
    <KeyboardOpen.Provider value={space > 0}>
      <View ref={page} collapsable={false} onLayout={measure} className={className} style={style}>
        {children}
        {space > 0 ? <Box style={{ height: space }} /> : null}
      </View>
    </KeyboardOpen.Provider>
  );
}

/** Scrolls so the focused field is inside the scroll view. A field outside it (a footer) is left alone. */
function revealField(scroll: ScrollRef | null) {
  const field = TextInput.State.currentlyFocusedInput() as unknown as ComponentRef<typeof View> | null;
  const inner = scroll?.getInnerViewRef() as ComponentRef<typeof View> | null | undefined;
  if (!scroll || !field || !inner || !inner.contains(field)) return;
  (scroll as unknown as ComponentRef<typeof View>).measureInWindow((_sx, top, _sw, viewport) => {
    field.measureInWindow((_x, y, _w, height) => {
      if (viewport <= 0 || (y >= top && y + height + FIELD_GAP <= top + viewport)) return;
      field.measureLayout(inner, (_left, offset) => scroll.scrollTo({ y: Math.max(0, offset + height + FIELD_GAP - viewport), animated: true }), () => undefined);
    });
  });
}
