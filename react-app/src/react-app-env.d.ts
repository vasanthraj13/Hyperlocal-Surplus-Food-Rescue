/// <reference types="vite/client" />

type SimmerAuthUser = {
  user_id: string;
  email_id: string;
  first_name?: string;
  last_name?: string;
};

type SimmerCatalystSDK = {
  auth: {
    isUserAuthenticated: () => Promise<{ content: SimmerAuthUser }>;
    generateAuthToken: () => Promise<{ access_token: string }>;
    signIn: (containerId: string, options: { redirect_url: string }) => void;
    signUp: (options: {
      first_name: string;
      last_name: string;
      email_id: string;
      platform_type: 'web';
      redirect_url: string;
    }) => Promise<unknown>;
    signOut: (redirectUrl: string) => void;
  };
};

interface Window {
  catalyst?: SimmerCatalystSDK;
  simmerCatalystReady: Promise<void>;
}
