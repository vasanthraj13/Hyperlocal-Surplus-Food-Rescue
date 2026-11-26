import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';

function loadCatalystWebSDK(): Promise<void> {
  return new Promise((resolve, reject) => {
    const sdkScript = document.createElement('script');
    sdkScript.src = 'https://static.zohocdn.com/catalyst/sdk/js/4.6.2/catalystWebSDK.js';
    sdkScript.onerror = () => reject(new Error('The Catalyst Web SDK could not be loaded.'));
    sdkScript.onload = () => {
      const initScript = document.createElement('script');
      initScript.src = '/__catalyst/sdk/init.js';
      initScript.onerror = () => reject(new Error('Catalyst Authentication could not be initialized.'));
      initScript.onload = () => resolve();
      document.head.appendChild(initScript);
    };
    document.head.appendChild(sdkScript);
  });
}

window.simmerCatalystReady = loadCatalystWebSDK();

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
