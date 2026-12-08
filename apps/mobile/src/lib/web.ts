import * as WebBrowser from 'expo-web-browser';

/** The Kadao web app (legal pages, photos given as web paths). Defaults to the staging site. */
export const WEB_ORIGIN = (process.env.EXPO_PUBLIC_WEB_URL || 'https://kadao.vercel.app').replace(/\/$/, '');

export const webUrl = (path: string) => `${WEB_ORIGIN}${path}`;

/** Opens a public web page (privacy, terms, refunds) in an in-app browser. */
export const openWebPage = (path: string) => WebBrowser.openBrowserAsync(webUrl(path)).catch(() => undefined);
