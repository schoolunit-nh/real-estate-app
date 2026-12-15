import { initializeApp, getApps } from "firebase/app";
import { getMessaging, getToken, isSupported, onMessage } from "firebase/messaging";
import { notificationsApi } from "./api/notifications.api";

function getFirebaseConfig() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
  const messagingSenderId = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID as string | undefined;
  if (!apiKey || !projectId || !messagingSenderId || !appId) return null;
  return {
    apiKey,
    authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ?? `${projectId}.firebaseapp.com`,
    projectId,
    messagingSenderId,
    appId,
  };
}

export function isFcmConfigured(): boolean {
  return Boolean(getFirebaseConfig() && import.meta.env.VITE_FIREBASE_VAPID_KEY);
}

export async function enableFcmWebPush(): Promise<{ ok: boolean; message: string }> {
  const config = getFirebaseConfig();
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
  if (!config || !vapidKey) {
    return {
      ok: false,
      message: "Browser push notifications are currently unavailable.",
    };
  }
  const supported = await isSupported().catch(() => false);
  if (!supported || !("Notification" in window) || !("serviceWorker" in navigator)) {
    return { ok: false, message: "Push notifications are not supported in this browser." };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, message: "Browser notification permission was not granted." };
  }

  const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  const messaging = getMessaging(app);
  const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
  const token = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: registration,
  });

  if (!token) {
    return { ok: false, message: "Could not enable browser push notifications right now. Please try again." };
  }

  await notificationsApi.registerPushToken(token, navigator.userAgent.slice(0, 60));
  try {
    localStorage.setItem("jajarent.fcm_token", token);
  } catch {
    /* ignore storage error */
  }
  return { ok: true, message: "Push notifications enabled on this browser." };
}

export function getSavedFcmToken(): string | null {
  try {
    return localStorage.getItem("jajarent.fcm_token");
  } catch {
    return null;
  }
}

export function clearSavedFcmToken(): void {
  try {
    localStorage.removeItem("jajarent.fcm_token");
  } catch {
    /* ignore */
  }
}

export async function subscribeForegroundPush(
  onReceive: (payload: { title?: string; body?: string; targetRoute?: string }) => void,
): Promise<() => void> {
  const config = getFirebaseConfig();
  if (!config) return () => {};
  const supported = await isSupported().catch(() => false);
  if (!supported) return () => {};
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  const messaging = getMessaging(app);
  return onMessage(messaging, (payload) => {
    onReceive({
      title: payload.notification?.title,
      body: payload.notification?.body,
      targetRoute: payload.data?.target_route,
    });
  });
}
